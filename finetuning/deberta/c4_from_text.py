"""DeBERTa NER + DeBERTa relatii + reguli de interactiune -> C4 JSON/DSL (v3).

Pipeline demonstrativ hibrid. JSON valid structural nu implica evaluare
semantica end-to-end. Nu se modifica checkpointurile existente.
"""

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.models.architecture import (  # noqa: E402
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
)
from app.services.validation import ArchitectureModelValidator  # noqa: E402
from app.services.structurizr import StructurizrDSLGenerator  # noqa: E402


def entities(text, tokenizer, model, device, torch):
    batch = tokenizer(text, truncation=True, max_length=256,
                      return_offsets_mapping=True, return_tensors="pt")
    offsets = batch.pop("offset_mapping")[0].tolist()
    with torch.inference_mode():
        logits = model(**{k: v.to(device) for k, v in batch.items()}).logits
    labels = logits.argmax(-1)[0].tolist()

    mentions = []
    current = None

    def finish():
        nonlocal current
        if current:
            kind, start, end = current
            name = text[start:end].strip(" ,.;:()[]{}\"'")
            if name:
                mentions.append((name, kind))
        current = None

    for (start, end), label in zip(offsets, labels):
        tag = model.config.id2label[label]
        if start == end or tag == "O" or "-" not in tag:
            finish()
            continue
        prefix, kind = tag.split("-", 1)
        if (prefix == "B" or not current or current[0] != kind
                or start > current[2] + 1):
            finish()
            current = (kind, start, end)
        else:
            current = (kind, current[1], end)
    finish()
    return list({(name.casefold(), kind): (name, kind)
                 for name, kind in mentions}.values())


def clean_mentions(mentions, project_name):
    if not project_name:
        return mentions
    cleaned = []
    for name, kind in mentions:
        if name.casefold() == project_name.casefold():
            if kind == "software_system":
                cleaned.append((name, kind))
            continue
        if re.search(rf"(?<!\w){re.escape(name)}(?!\w)",
                     project_name, flags=re.IGNORECASE):
            continue
        cleaned.append((name, kind))
    return cleaned


def add_explicit_actors(text, mentions):
    """Regula limitata: extrage subiectul simplu din «Customers use ...»."""
    known = {(n.casefold(), k) for n, k in mentions}
    for match in re.finditer(
        r"\b([A-Z][a-z]+s?)\s+(?:use|uses|access|accesses)\b",
        text,
    ):
        name = match.group(1)
        if (name.casefold(), "person") not in known:
            mentions.append((name, "person"))
            known.add((name.casefold(), "person"))
    return mentions


def named_in(sentence, name):
    return re.search(rf"(?<!\w){re.escape(name)}(?!\w)",
                     sentence, flags=re.IGNORECASE)


def prune_nested_mentions(mentions, text):
    """Elimina mentionarea scurta numai daca apare exclusiv in nume mai lungi.

    Exemplu: `Instructor` este in `Fitness Instructor`, dar nu apare separat.
    Daca apare separat in alt context, este pastrat. Nu foloseste etichete gold.
    """
    names = {name.casefold(): name for name, _ in mentions}
    result = []
    for name, kind in mentions:
        super_names = [long for long in names.values()
                       if len(long) > len(name) and named_in(long, name)]
        if super_names:
            without_full = text
            for longer in sorted(super_names, key=len, reverse=True):
                without_full = re.sub(
                    rf"(?<!\w){re.escape(longer)}(?!\w)",
                    lambda m: " " * len(m.group(0)),
                    without_full, flags=re.IGNORECASE,
                )
            if not named_in(without_full, name):
                continue
        result.append((name, kind))
    # Deduplicam dupa nume/tip, pastrand prima aparitie.
    return list({(name.casefold(), kind): (name, kind)
                 for name, kind in result}.values())


def explicitly_external(text, name):
    """Semnale contextuale explicite, nu clasificare dupa sufixul numelui."""
    escaped = re.escape(name)
    patterns = [
        rf"\b(?:independent|external|third.party)\s+{escaped}(?!\w)",
        rf"(?<!\w){escaped}(?!\w)\s+(?:is|operates as)\s+"
        rf"(?:an?\s+)?(?:independent|external|third.party)\b",
    ]
    return any(re.search(pat, text, flags=re.IGNORECASE) for pat in patterns)


def make_elements(mentions, project_name, text):
    # Nicio informatie din gold_model nu intra aici.
    mentions = prune_nested_mentions(mentions, text)
    systems = [n for n, k in mentions if k == "software_system"]
    main = project_name or (systems[0] if systems else None)
    if not main:
        raise ValueError("NER nu a gasit sistemul principal. Foloseste --project-name.")

    records = [{"id": "system", "name": main, "type": "software_system",
                "description": "Main software system", "technology": None,
                "parent_id": None}]
    seen = {main.casefold()}

    for name, kind in mentions:
        if name.casefold() in seen:
            continue
        if kind not in {"person", "software_system", "external_system",
                        "container", "component"}:
            continue
        # Aplicam o regula numai cand exista dovada explicita de independenta.
        if explicitly_external(text, name):
            kind = "external_system"
        elif (kind == "container" and re.search(r"\bProvider$", name, re.I)
              and re.search(rf"\b(?:calls?|invokes?)\s+{re.escape(name)}\b",
                            text, re.I)):
            # Pastreaza compatibilitatea cu demonstratia Retail Portal din v2.
            # Este o euristica, nu o clasificare DeBERTa.
            kind = "external_system"
        seen.add(name.casefold())
        records.append({"id": f"e{len(records)}", "name": name, "type": kind,
                        "description": "Detected by DeBERTa or lexical rule",
                        "technology": None,
                        "parent_id": "system" if kind == "container" else None})

    container_ids = [r["id"] for r in records if r["type"] == "container"]
    result = []
    for element in records:
        if element["type"] == "component":
            if len(container_ids) != 1:
                print(f"WARNING: componenta {element['name']} exclusa: "
                      "parinte ambiguu", file=sys.stderr)
                continue
            element["parent_id"] = container_ids[0]
        result.append(element)
    if len(result) > 24:
        print("WARNING: au fost pastrate numai 24 de elemente", file=sys.stderr)
    return main, result[:24]


def threshold_from_validation():
    path = HERE / "config" / "relation_threshold_balanced.json"
    if not path.exists():
        raise FileNotFoundError(f"Lipseste: {path}")
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    for key in ("threshold", "selected_threshold", "best_threshold"):
        if isinstance(data.get(key), (int, float)):
            return float(data[key])
    raise ValueError(f"Prag negasit in configuratie. Chei: {list(data)}")


# Se aplica numai relatiilor de interactiune, nu celor de continere.
VERB_RE = re.compile(
    r"\b(uses?|calls?|invokes?|writes?|reads?|stores?|sends?|"
    r"publishes?|requests?|queries?|accesses?|connects?|communicates?)\b",
    re.IGNORECASE,
)
STRICT_VERBS = {"use", "uses", "call", "calls", "invoke", "invokes",
                "write", "writes", "read", "reads", "store", "stores",
                "send", "sends", "publish", "publishes", "request", "requests"}


def split_clauses(text):
    """Separare pragmatica a clauzelor; nu parser gramatical complet."""
    return [x.strip() for x in re.split(r";|(?<=[.!?])\s+", text) if x.strip()]


def other_entity_between(clause, start, end, source, destination, names):
    """Impiedica o legatura sa sara peste un alt element C4 mentionat."""
    middle = clause[start:end]
    for other in names:
        if other.casefold() in {source.casefold(), destination.casefold()}:
            continue
        if named_in(middle, other):
            return True
    return False


def directional_evidence(text, source, destination, names=()):
    """Dovada de relatie directionata, cu verbul legat de subiectul lui.

    Nu accepta orice verb arbitrar intre numele a doua elemente.
    Mai permite cererile formulate invers: `B answers requests sent by A`
    inseamna A -> B. Nu ofera acoperire completa pentru engleza naturala.
    """
    src_re = re.compile(rf"(?<!\w){re.escape(source)}(?!\w)", re.I)
    dst_re = re.compile(rf"(?<!\w){re.escape(destination)}(?!\w)", re.I)

    for clause in split_clauses(text):
        # Ex: "Competition Federation Registry answers lookup requests
        #      sent by Service Backend" -> Service Backend -> Federation.
        for dst_match in dst_re.finditer(clause):
            for src_match in src_re.finditer(clause):
                if dst_match.end() >= src_match.start():
                    continue
                section = clause[dst_match.end():src_match.start()]
                if len(section) <= 140 and re.search(
                    r"\b(?:answers?|responds? to|receives?)\b"
                    r"[^;.!?]{0,80}\brequests?\b"
                    r"[^;.!?]{0,50}\b(?:sent|made|issued|submitted)\s+by\s*$",
                    section, flags=re.IGNORECASE,
                ):
                    if not other_entity_between(clause, dst_match.end(),
                                                src_match.start(), source,
                                                destination, names):
                        return "requests"

        # Ex: "A uses B", "A calls B", "A writes data to B".
        # Verbul trebuie sa urmeze imediat dupa subiect (cu posibile adverbe).
        for src_match in src_re.finditer(clause):
            remaining = clause[src_match.end():]
            verb_match = re.match(
                r"\s+(?:(?:also|directly|periodically|then|securely)\s+)*"
                r"(uses?|calls?|invokes?|writes?|reads?|stores?|sends?|"
                r"publishes?|requests?|queries?|accesses?|connects?|communicates?)\b",
                remaining, flags=re.IGNORECASE,
            )
            if not verb_match:
                continue
            for dst_match in dst_re.finditer(clause):
                if dst_match.start() < src_match.end() + verb_match.end():
                    continue
                if dst_match.start() - src_match.end() > 125:
                    continue
                if other_entity_between(clause, src_match.end(),
                                        dst_match.start(), source,
                                        destination, names):
                    continue
                return verb_match.group(1).lower()
    return None


def relation_predictions(text, elements, tokenizer, model, threshold, device, torch):
    # Refolosim EXACT aceeasi formatare ca la antrenare.
    from train_small_relations import pair_description

    pairs = [(i, j) for i in range(len(elements))
             for j in range(len(elements)) if i != j]
    relationships = []
    counts = {"accepted_by_model_and_text": 0,
              "accepted_by_explicit_rule": 0,
              "rejected_without_directional_evidence": 0}

    for offset in range(0, len(pairs), 16):
        group = pairs[offset:offset + 16]
        prompts = []
        for i, j in group:
            src, dst = elements[i], elements[j]
            prompts.append(pair_description({
                "description": text,
                "source_name": src["name"],
                "source_type": src["type"],
                "destination_name": dst["name"],
                "destination_type": dst["type"],
            }))
        batch = tokenizer([text] * len(group), prompts,
                          truncation=True, padding="max_length",
                          max_length=192, return_tensors="pt")
        with torch.inference_mode():
            logits = model(**{k: v.to(device) for k, v in batch.items()}).logits
            probs = torch.softmax(logits, dim=-1)[:, 1].tolist()

        for (i, j), prob in zip(group, probs):
            src, dst = elements[i], elements[j]
            verb = directional_evidence(
                text, src["name"], dst["name"],
                names=[element["name"] for element in elements],
            )
            if not verb:
                if prob >= threshold:
                    counts["rejected_without_directional_evidence"] += 1
                continue
            if prob >= threshold:
                counts["accepted_by_model_and_text"] += 1
            elif verb in STRICT_VERBS:
                counts["accepted_by_explicit_rule"] += 1
            else:
                continue
            relationships.append(ArchitectureRelationship(
                source_id=src["id"], destination_id=dst["id"],
                description=f"{verb.capitalize()} (text evidence)",
                technology=None,
            ))
    return relationships, counts


def main():
    parser = argparse.ArgumentParser(description="DeBERTa + text rules -> C4 JSON/DSL")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--text")
    group.add_argument("--file", type=Path)
    parser.add_argument("--project-name")
    parser.add_argument("--output", type=Path,
                        default=HERE / "reports" / "c4_demo.json")
    parser.add_argument("--dsl", type=Path)
    args = parser.parse_args()

    text = (args.text if args.text is not None
            else args.file.read_text(encoding="utf-8-sig")).strip()
    if not text:
        parser.error("Descrierea nu poate fi goala")

    import torch
    from transformers import (AutoTokenizer, AutoModelForTokenClassification,
                              AutoModelForSequenceClassification)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ner_path = HERE / "outputs" / "small_entities" / "best_model"
    rel_path = HERE / "outputs" / "small_relations_balanced" / "best_model"
    print(f"Incarc modelele DeBERTa pe {device}...", file=sys.stderr)
    ner_tok = AutoTokenizer.from_pretrained(ner_path, use_fast=True)
    ner_model = AutoModelForTokenClassification.from_pretrained(ner_path).to(device).eval()
    rel_tok = AutoTokenizer.from_pretrained(rel_path, use_fast=True)
    rel_model = AutoModelForSequenceClassification.from_pretrained(rel_path).to(device).eval()

    detected = entities(text, ner_tok, ner_model, device, torch)
    print("Entitati DeBERTa:", detected, file=sys.stderr)
    detected = add_explicit_actors(text, clean_mentions(detected, args.project_name))
    print("Entitati dupa postprocesare:", detected, file=sys.stderr)

    project, raw_elements = make_elements(detected, args.project_name, text)
    elements = [ArchitectureElement(**e) for e in raw_elements]
    relations, counts = relation_predictions(
        text, raw_elements, rel_tok, rel_model,
        threshold_from_validation(), device, torch,
    )
    result = ArchitectureModel(project_name=project, description=text,
                               elements=elements, relationships=relations)
    ArchitectureModelValidator().validate_or_raise(result)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result.model_dump(mode="json"),
                                      ensure_ascii=False, indent=2), encoding="utf-8")
    if args.dsl:
        args.dsl.parent.mkdir(parents=True, exist_ok=True)
        args.dsl.write_text(StructurizrDSLGenerator().generate(result), encoding="utf-8")

    print(f"PASS: JSON C4 valid structural: {args.output}")
    print(f"Elemente: {len(elements)}, relatii: {len(relations)}")
    print("Surse relatii:", counts)
    if args.dsl:
        print(f"PASS: Structurizr DSL: {args.dsl}")
    print("ATENTIE: Reguli lexicale demonstrative; evalueaza end-to-end pe validation.")


if __name__ == "__main__":
    main()
