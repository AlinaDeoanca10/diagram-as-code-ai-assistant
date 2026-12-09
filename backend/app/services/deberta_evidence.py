"""Conservative, explicit-text C4 recovery for the DeBERTa app adapter (V4).

This module does NOT use labels/gold data or retrain models.  It only extracts
simple subject-action-object statements with capitalized entity names, such as
'Check-in Portal calls Check-in API' and 'API writes records to Database'.

V3 remains frozen for its published evaluation; this is a NEW application-only
hybrid variant. False positives/negations must be reviewed on validation.
"""

from __future__ import annotations

from dataclasses import dataclass
import re

from app.models.architecture import ArchitectureRelationship

TOKEN = r"[A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*"
NAME = rf"{TOKEN}(?:\s+{TOKEN}){{0,5}}"
ACTIONS = (
    r"use|uses|access|accesses|call|calls|invoke|invokes|"
    r"write|writes|read|reads|store|stores|save|saves|"
    r"send|sends|publish|publishes|request|requests|"
    r"query|queries|connect|connects|communicate|communicates"
)
START = re.compile(rf"^\s*(?P<src>{NAME})\s+(?P<verb>(?i:{ACTIONS}))\b(?P<tail>.*)$")
TARGET = rf"(?:(?i:a|an|the)\s+)?(?P<ext>(?i:external|independent|third-party)\s+)?(?P<dst>{NAME})\b"
DIRECT = re.compile(rf"^\s*{TARGET}")
NEGATED = re.compile(
    r"\b(?:no|not|never|without|unbuilt|planned|future|hypothetical|"
    r"not\s+yet|does\s+not|do\s+not|has\s+not|will\s+be)\b",
    re.IGNORECASE,
)
JUNK_NAMES = {"a", "an", "the", "in", "to", "of", "by", "with", "and", "or",
              "is", "no", "not", "it", "for", "on", "at", "as", "are", "be"}


@dataclass(frozen=True)
class TextLink:
    source: str
    destination: str
    verb: str
    target_external: bool = False


# DEBERTA_V4_ACTOR_NAME_FIX
# Normalize C4 PERSON/actor labels that start with a grammatical determiner.
# Important: do not normalize software-system/container/external-system names.
_ACTOR_PREFIX = re.compile(r"^(?:a|an|the|its|their|our)\s+", re.IGNORECASE)


def normalize_actor_name(name: str) -> str:
    """For a PERSON, drop one initial determiner, preserving the actual role name."""
    return _ACTOR_PREFIX.sub("", name.strip(), count=1).strip()


# DEBERTA_V4_CONTAINER_ALIAS_FIX
# Only strip an initial article when the bare entity is ALREADY recognized by NER.
# This avoids creating both "Booking API" and "The Booking API" while preserving
# genuine proper names such as "The Weather Company" when no bare NER name exists.
_ENTITY_ARTICLE = re.compile(r"^(?:the|a|an)\s+(.+)$", re.IGNORECASE)


def canonicalize_known_entity(name: str, known_nonperson_names: set[str]) -> str:
    match = _ENTITY_ARTICLE.match(name.strip())
    if match and match.group(1).casefold() in known_nonperson_names:
        return match.group(1)
    return name.strip()


def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|;\s*|\n+", text)
            if s.strip()]


def introductory_system(text: str) -> str | None:
    """Use only an EXPLICIT name at the beginning, not reference/gold labels."""
    first = split_sentences(text)[:1]
    if not first:
        return None
    pattern = (
        r"^\s*(?:(?i:a|an|the)\s+)?"
        r"(?P<name>(?:[A-Za-z][A-Za-z0-9-]*\s+){1,6}"
        r"(?i:system|platform|portal|application))\b"
        r"(?=\s+(?i:is|allows|lets|serves|provides|enables|supports)\b)"
    )
    match = re.match(pattern, first[0])
    if not match:
        return None
    name = match.group("name").strip()
    if name.split()[0].casefold() in {"this", "that", "external", "independent"}:
        return None
    return " ".join(w.capitalize() if w.islower() else w for w in name.split())


def explicit_links(text: str) -> list[TextLink]:
    """Find explicit interactions; do not infer mere co-occurrence or negated items."""
    links: list[TextLink] = []
    seen: set[tuple[str, str]] = set()
    for sentence in split_sentences(text):
        if NEGATED.search(sentence):
            continue
        match = START.match(sentence)
        if not match:
            continue
        src = match.group("src").strip()
        verb = match.group("verb").casefold()
        # In C4, the subject of "X uses/accesses Y" is a person/actor.
        # "The Building Auditor uses Public Kiosk" -> "Building Auditor".
        if verb in {"use", "uses", "access", "accesses"}:
            src = normalize_actor_name(src)
        tail = match.group("tail")
        if verb in {"use", "uses", "access", "accesses", "call", "calls",
                    "invoke", "invokes"}:
            target_match = DIRECT.search(tail)
        elif verb in {"store", "stores", "save", "saves", "write", "writes",
                      "read", "reads", "query", "queries"}:
            target_match = re.search(
                rf"\b(?i:in|into|to|from)\s+{TARGET}", tail
            )
        elif verb in {"send", "sends", "publish", "publishes", "request", "requests",
                      "connect", "connects", "communicate", "communicates"}:
            target_match = re.search(
                rf"\b(?i:to|through|via|from|into|with)\s+{TARGET}", tail
            )
        else:
            target_match = None
        if not target_match:
            continue
        dst = target_match.group("dst").strip()
        if src.casefold() == dst.casefold():
            continue
        key = (src.casefold(), dst.casefold())
        if key not in seen:
            links.append(TextLink(src, dst, verb, bool(target_match.group("ext"))))
            seen.add(key)
    return links


def fragment_only_in_full_names(text: str, short: str, full_names: list[str]) -> bool:
    """Only remove a short NER fragment if all occurrences sit in complete names."""
    super_names = [name for name in full_names
                   if len(name) > len(short)
                   and re.search(rf"(?<!\w){re.escape(short)}(?!\w)", name, re.I)]
    if not super_names:
        return False
    remainder = text
    for long_name in sorted(super_names, key=len, reverse=True):
        remainder = re.sub(rf"(?<!\w){re.escape(long_name)}(?!\w)",
                           lambda m: " " * len(m.group()), remainder, flags=re.I)
    return not re.search(rf"(?<!\w){re.escape(short)}(?!\w)", remainder, flags=re.I)


# NEGATION_SCOPE_V4_FIX
# Nu respingem o entitate doar pentru ca in aceeasi propozitie apare "not".
# Exemplu: "District Heating Tickets does not let ..." nu neaga existenta
# sistemului District Heating Tickets.
def entity_is_explicitly_absent(sentence: str, name: str) -> bool:
    """Semnale simple, locale, despre absenta ori planificarea entitatii.

    False = nu exista dovada explicita de absenta, NU "entitate confirmata".
    """
    token = rf"(?<!\w){re.escape(name)}(?!\w)"
    qualifiers = r"(?:(?:any|a|an|the|internal|external|planned)\s+){0,3}"

    # "no Database", "without any Payment Provider".
    if re.search(rf"\b(?:no|without)\s+{qualifiers}{token}", sentence, re.I):
        return True

    # O lista explicit negata: "no database or external payment provider".
    negated_list = re.search(r"\b(?:no|without)\s+([^,.;!?]{0,90})", sentence, re.I)
    if negated_list and re.search(
        rf"\b(?:or|and)\s+{qualifiers}{token}", negated_list.group(1), re.I
    ):
        return True

    # "Chatbot is planned", "Payment Provider has not been implemented".
    if re.search(
        rf"{token}\s+(?:(?:is|are|was|were|has|have)\s+)?"
        rf"(?:only\s+)?(?:planned\b|unbuilt\b|"
        rf"not\s+(?:yet\s+)?(?:implemented|available|deployed|built|existing)\b|"
        rf"not\s+been\s+(?:implemented|deployed|built)\b)",
        sentence, re.I
    ):
        return True
    return False


def augment_mentions(text: str, mentions: list[tuple[str, str]],
                     main_name: str | None) -> tuple[list[tuple[str, str]], list[TextLink], dict]:
    """Merge NER with evidence candidates; reject isolated artifacts and negated-only names."""
    # Canonicalize aliases from explicit clauses before creating new C4 nodes.
    # The canonical name must already be supplied by NER; this is not a blind
    # "remove The" rule for arbitrary product names.
    known_nonperson = {name.casefold() for name, kind in mentions
                       if kind != "person"}
    links: list[TextLink] = []
    seen_normalized: set[tuple[str, str]] = set()
    for link in explicit_links(text):
        src = canonicalize_known_entity(link.source, known_nonperson)
        dst = canonicalize_known_entity(link.destination, known_nonperson)
        pair = (src.casefold(), dst.casefold())
        if pair not in seen_normalized:
            links.append(TextLink(src, dst, link.verb, link.target_external))
            seen_normalized.add(pair)
    candidates: dict[str, tuple[str, str]] = {}
    for link in links:
        source_kind = "software_system" if (main_name and link.source.casefold() == main_name.casefold()) else (
            "person" if link.verb in {"use", "uses", "access", "accesses"} else "container"
        )
        destination_kind = (
            "external_system" if link.target_external else
            "software_system" if main_name and link.destination.casefold() == main_name.casefold() else
            "container"
        )
        candidates.setdefault(link.source.casefold(), (link.source, source_kind))
        # Explicit external classification outranks earlier heuristic.
        if link.destination.casefold() not in candidates or link.target_external:
            candidates[link.destination.casefold()] = (link.destination, destination_kind)
    if main_name:
        candidates[main_name.casefold()] = (main_name, "software_system")

    full_names = [x[0] for x in candidates.values()]
    result: dict[str, tuple[str, str]] = {}
    removed = 0
    for name, kind in mentions:
        name = name.strip()
        if kind != "person":
            name = canonicalize_known_entity(name, known_nonperson)
        # Match NER spans against canonically extracted explicit actors;
        # otherwise "The Resident" and "Resident" become duplicate nodes.
        if kind == "person":
            canonical = normalize_actor_name(name)
            if (canonical and canonical.casefold() in candidates
                    and candidates[canonical.casefold()][1] == "person"):
                name = canonical
        if (not name or name.casefold() in JUNK_NAMES
                or name.endswith("-") or name.startswith("-")):
            removed += 1
            continue
        # NER mentions must be actual text spans, never invented standalone labels.
        if not re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text, re.I):
            removed += 1
            continue
        if main_name and name.casefold() == main_name.casefold():
            result[name.casefold()] = (main_name, "software_system")
            continue
        if fragment_only_in_full_names(text, name, full_names):
            removed += 1
            continue
        # If a detected entity appears exclusively in a negated/planned sentence,
        # omit it rather than invent a nonexistent system.
        occurrences = [s for s in split_sentences(text)
                       if re.search(rf"(?<!\w){re.escape(name)}(?!\w)", s, re.I)]
        if occurrences and all(entity_is_explicitly_absent(s, name) for s in occurrences):
            removed += 1
            continue
        result.setdefault(name.casefold(), (name, kind))

    added = 0
    corrected_types = 0
    for key, value in candidates.items():
        if key not in result:
            result[key] = value
            added += 1
        elif result[key][1] != value[1]:
            # Preserve a specific NER type unless text supplies stronger evidence.
            if value[1] in ("person", "external_system", "software_system"):
                result[key] = value
                corrected_types += 1
    return list(result.values()), links, {
        "lexical_added_elements": added,
        "pruned_fragments": removed,
        "explicit_type_corrections": corrected_types,
        "explicit_links_found": len(links),
    }


def add_evidence_relationships(elements: list, relationships: list,
                               links: list[TextLink]) -> tuple[list, int]:
    """Add only explicit directed links whose endpoints exist in the final C4 model."""
    def field(element, key):
        return element[key] if isinstance(element, dict) else getattr(element, key)

    by_name = {field(el, "name").casefold(): field(el, "id") for el in elements}
    seen = {(r.source_id, r.destination_id) for r in relationships}
    output = list(relationships)
    added = 0
    for link in links:
        source_id = by_name.get(link.source.casefold())
        dest_id = by_name.get(link.destination.casefold())
        if not source_id or not dest_id or source_id == dest_id:
            continue
        pair = (source_id, dest_id)
        if pair not in seen:
            output.append(ArchitectureRelationship(
                source_id=source_id,
                destination_id=dest_id,
                description=f"{link.verb.capitalize()} (explicit text rule)",
                technology=None,
            ))
            added += 1
            seen.add(pair)
    return output, added
