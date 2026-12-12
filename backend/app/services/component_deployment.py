"""Component and Deployment extraction from explicit sentences (App V5).

Runs AFTER any parser (DeBERTa, LLM or rules) and enriches the single shared
architecture model with:

* C4 components declared inside a known container, e.g.
  "The Library API contains a Book Controller, a Loan Service and a Notification Sender."
* relationships between components and other elements, e.g.
  "The Loan Service reads data from the Library Database."
* deployment nodes and the containers deployed on them, e.g.
  "The Order Service runs on a Kubernetes cluster hosted in Google Cloud."

The DeBERTa training data (small_data_150) contains no component or deployment
annotations, so these elements cannot be predicted by the model. This module is
a transparent, rule-based extractor; its quality is measured separately on a
held-out set (backend/scripts/evaluate_component_deployment.py). It never uses
gold annotations at inference time and never removes elements found by the parser.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import re

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    DeploymentNode,
    ElementType,
)

# ---------------------------------------------------------------- text utils --

_ARTICLE = re.compile(r"^(?:the|a|an|its|their|our|each|every|one|single)\s+", re.IGNORECASE)
_NEGATION = re.compile(
    r"\b(?:not|never|no longer|will|later|planned|future|yet|maybe|might|could|should)\b",
    re.IGNORECASE,
)
# Capitalized tokens, acronyms and product-like tokens (Next.js, Vue.js, PDF).
_CAP_TOKEN = r"(?:[A-Z][A-Za-z0-9.+#-]*)"
_CAP_NAME = re.compile(rf"{_CAP_TOKEN}(?:\s+{_CAP_TOKEN}){{0,4}}")
_COUNT_WORDS = r"(?:two|three|four|five|six|seven|several|many|some|\d+)"


def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]


def _strip_articles(value: str) -> str:
    value = value.strip(" ,.;:()[]\"'")
    previous = None
    while previous != value:
        previous = value
        value = _ARTICLE.sub("", value).strip()
    return value


def _norm(value: str) -> str:
    return re.sub(r"\s+", " ", _strip_articles(value)).casefold()


def _slug(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", value.casefold()).strip("_")
    return slug or "item"


# ------------------------------------------------------------- name lookup --

_GENERIC_HEADS = (
    "backend", "frontend", "api", "service", "server", "database", "app",
    "application", "website", "portal", "dashboard", "gateway", "engine",
)


@dataclass
class _Index:
    """Known element names (and safe aliases) -> element id."""

    names: dict[str, str] = field(default_factory=dict)

    def add(self, name: str, element_id: str) -> None:
        key = _norm(name)
        if key and key not in self.names:
            self.names[key] = element_id

    def pattern(self) -> re.Pattern[str] | None:
        if not self.names:
            return None
        alternatives = sorted(self.names, key=len, reverse=True)
        body = "|".join(re.escape(a) for a in alternatives)
        return re.compile(rf"(?<![\w-])(?:the\s+|an?\s+)?({body})(?![\w-])", re.IGNORECASE)

    def find_all(self, text: str) -> list[tuple[int, int, str]]:
        pattern = self.pattern()
        if pattern is None:
            return []
        return [(m.start(1), m.end(1), self.names[m.group(1).casefold()])
                for m in pattern.finditer(text)]


def _build_index(model: ArchitectureModel) -> _Index:
    index = _Index()
    for element in model.elements:
        index.add(element.name, element.id)
    # Unique generic aliases for containers ("the backend", "the database").
    containers = [e for e in model.elements if e.type == ElementType.CONTAINER]
    for head in _GENERIC_HEADS:
        owners = [c for c in containers if re.search(rf"\b{head}\b", c.name, re.IGNORECASE)]
        if len(owners) == 1:
            index.add(head, owners[0].id)
    for container in containers:
        if container.technology:
            same = [c for c in containers if c.technology == container.technology]
            if len(same) == 1:
                index.add(container.technology, container.id)
    return index


# ------------------------------------------------------------- components --

_DECLARE = (
    r"(?:contains|includes|has|have|consists\s+of|is\s+composed\s+of|is\s+made\s+up\s+of|"
    r"is\s+built\s+from|is\s+built\s+of|comprises|is\s+split\s+into|is\s+divided\s+into)"
)
_INSIDE = re.compile(
    r"^\s*(?:inside|within|in)\s+(?:the\s+)?(?P<host>.+?),?\s+there\s+(?:are|is)\s+(?P<items>.+)$",
    re.IGNORECASE,
)
_PRONOUN = re.compile(rf"^\s*it\s+(?:also\s+)?{_DECLARE}\s+(?P<items>.+)$", re.IGNORECASE)
_LIST_PREFIX = re.compile(
    rf"^(?:{_COUNT_WORDS}\s+)?(?:main\s+|internal\s+|core\s+)?"
    r"(?:components?|modules?|parts?|building\s+blocks?)\s*(?:[:,]|are|is)?\s*",
    re.IGNORECASE,
)
_NOT_COMPONENT_WORDS = {
    "data", "information", "users", "user", "endpoints", "endpoint", "tables",
    "records", "features", "responsibilities", "access",
}


def _component_items(items: str, known: _Index) -> list[str]:
    items = re.split(r"[.;]", items)[0]
    items = _LIST_PREFIX.sub("", items.strip())
    names: list[str] = []
    for part in re.split(r",\s*(?:and\s+)?|\s+and\s+|\s+as\s+well\s+as\s+", items):
        part = _strip_articles(part)
        if not part:
            continue
        match = _CAP_NAME.match(part)
        if not match:
            continue
        name = match.group(0).strip()
        # "Device Registry component" -> "Device Registry"
        name = re.sub(r"\s+(?:component|components|module)$", "", name)
        if len(name) < 2 or name.casefold() in _NOT_COMPONENT_WORDS:
            continue
        # Names the parser already typed (e.g. as container/person) are kept here;
        # enrich_architecture decides whether the explicit declaration re-types them.
        names.append(name)
    return list(dict.fromkeys(names))


def _subject_container(sentence: str, index: _Index, containers: set[str]) -> tuple[str, str] | None:
    """Container mentioned at the very start of the sentence, and the rest of it."""
    for start, end, element_id in index.find_all(sentence):
        prefix = sentence[:start].strip()
        if element_id in containers and re.fullmatch(r"(?i)(?:the|an?)?", prefix):
            return element_id, sentence[end:]
        break
    return None


def _extract_components(sentences, index, model):
    containers = {e.id for e in model.elements if e.type == ElementType.CONTAINER}
    found: list[tuple[str, str]] = []  # (name, container_id)
    last_subject: str | None = None
    for sentence in sentences:
        if _NEGATION.search(sentence):
            subject = _subject_container(sentence, index, containers)
            last_subject = subject[0] if subject else last_subject
            continue
        inside = _INSIDE.match(sentence)
        if inside:
            host = index.find_all(inside.group("host"))
            if host and host[0][2] in containers:
                found += [(n, host[0][2]) for n in _component_items(inside.group("items"), index)]
                last_subject = host[0][2]
                continue
        pronoun = _PRONOUN.match(sentence)
        if pronoun and last_subject:
            found += [(n, last_subject) for n in _component_items(pronoun.group("items"), index)]
            continue
        subject = _subject_container(sentence, index, containers)
        if not subject:
            last_subject = None
            continue
        container_id, rest = subject
        last_subject = container_id
        declared = re.match(
            rf"^(?:'s|’s)?\s*(?:(?:main|internal|core)\s+)?(?:components\s+are|{_DECLARE})\s+(?P<items>.+)$",
            rest.strip(), re.IGNORECASE,
        )
        if declared:
            found += [(n, container_id) for n in _component_items(declared.group("items"), index)]
    return found


# -------------------------------------------------- component relationships --

_ACTION = (
    r"uses|use|calls|call|invokes|sends|send|publishes|reads|read|writes|write|stores|store|"
    r"saves|queries|requests|notifies|charges|triggers|forwards|passes|downloads|uploads|"
    r"checks|consumes|retrieves|fetches|updates|loads|delegates\s+to|talks\s+to|depends\s+on|"
    r"connects\s+to|communicates\s+with|is\s+called\s+by"
)
_ACTION_RE = re.compile(rf"^\s*(?P<verb>{_ACTION})\b(?P<rest>.*)$", re.IGNORECASE)

_DATASTORE = re.compile(
    r"\b(?:redis|postgres(?:ql)?|mysql|mariadb|mongodb|cassandra|elasticsearch|kafka|"
    r"rabbitmq|influxdb|dynamodb|sql\s+server|oracle|sqlite|database|queue|topic|cache|bucket)\b",
    re.IGNORECASE,
)
_PREP_TARGET = re.compile(
    rf"\b(?:to|through|via|from|in|into|with|using|on)\s+(?:the\s+|an?\s+)?(?P<name>{_CAP_TOKEN}(?:\s+{_CAP_TOKEN}){{0,3}})"
)


_DIRECT_TARGET = re.compile(
    rf"^\s*(?:the\s+)?(?P<name>{_CAP_TOKEN}(?:\s+{_CAP_TOKEN}){{0,3}})"
)


def _verb_meaning(verb: str) -> str:
    verb = verb.casefold().split()[0]
    return {
        "reads": "Reads from", "read": "Reads from", "writes": "Writes to", "write": "Writes to",
        "stores": "Stores data in", "store": "Stores data in", "saves": "Stores data in",
        "queries": "Queries", "sends": "Sends data to", "send": "Sends data to",
        "publishes": "Publishes to", "notifies": "Sends notifications through",
        "charges": "Processes payments through",
    }.get(verb, "Uses")


def _extract_relationships(sentences, index, model, component_ids):
    """Returns (source_id, destination_id, description, new_external_names)."""
    results: list[tuple[str, str, str]] = []
    new_targets: list[tuple[str, str]] = []  # (source_id, unknown capitalized target)
    for sentence in sentences:
        if _NEGATION.search(sentence):
            continue
        mentions = index.find_all(sentence)
        if not mentions:
            continue
        start, end, source_id = mentions[0]
        if not re.fullmatch(r"(?i)(?:the|an?)?", sentence[:start].strip()):
            continue
        action = _ACTION_RE.match(sentence[end:])
        if not action:
            continue
        verb, rest = action.group("verb"), action.group("rest")
        rest_offset = len(sentence) - len(rest)
        rest = re.split(r"\b(?:while|whereas|but|because|so that|which|that)\b", rest)[0]
        targets = [m for m in mentions[1:] if m[0] >= rest_offset and m[0] < rest_offset + len(rest)]
        targets = [t for t in targets if t[2] != source_id]
        involved_component = source_id in component_ids or any(t[2] in component_ids for t in targets)
        if targets:
            if not involved_component:
                continue
            for _, _, destination_id in targets:
                results.append((source_id, destination_id, _verb_meaning(verb)))
        elif source_id in component_ids:
            # Unknown target named after a preposition ("sends emails through SendGrid").
            match = _DIRECT_TARGET.match(rest) or _PREP_TARGET.search(rest)
            name = match.group("name").strip(" .,;:") if match else ""
            if name and _norm(name) not in index.names:
                new_targets.append((source_id, name))
                results.append((source_id, f"__new__:{name}", _verb_meaning(verb)))
    return results, new_targets


# ------------------------------------------------------------- deployment --

# (pattern, provider, node name, technology). Provider None => standalone node.
_INFRA = [
    (r"(?:aws|amazon)\s+ec2|\bec2\b", "Amazon Web Services", "EC2", "Amazon EC2"),
    (r"(?:amazon|aws)\s+rds|\brds\b", "Amazon Web Services", "RDS", "Amazon RDS"),
    (r"(?:aws|amazon)\s+lambda|\blambda\b", "Amazon Web Services", "Lambda", "AWS Lambda"),
    (r"(?:amazon|aws)\s+ecs|\becs\b", "Amazon Web Services", "ECS", "Amazon ECS"),
    (r"(?:amazon|aws)\s+eks|\beks\b", "Amazon Web Services", "EKS", "Amazon EKS"),
    (r"(?:google\s+)?cloud\s+run", "Google Cloud", "Cloud Run", "Google Cloud Run"),
    (r"(?:google\s+)?cloud\s+sql", "Google Cloud", "Cloud SQL", "Google Cloud SQL"),
    (r"\bgke\b|google\s+kubernetes\s+engine", "Google Cloud", "GKE", "Google Kubernetes Engine"),
    (r"(?:azure\s+)?app\s+service", "Azure", "App Service", "Azure App Service"),
    (r"azure\s+sql(?:\s+database)?", "Azure", "Azure SQL", "Azure SQL Database"),
    (r"azure\s+functions?", "Azure", "Azure Functions", "Azure Functions"),
    (r"\baks\b|azure\s+kubernetes\s+service", "Azure", "AKS", "Azure Kubernetes Service"),
]
_PROVIDERS = [
    (r"\baws\b|amazon\s+web\s+services|\bamazon\b", "Amazon Web Services"),
    (r"google\s+cloud(?:\s+platform)?|\bgcp\b", "Google Cloud"),
    (r"\bazure\b|microsoft\s+azure", "Azure"),
]
_INFRA_WORDS = re.compile(
    r"\b(?:server|servers|cluster|machine|vm|instance|instances|data\s*cent(?:er|re)|cloud|"
    r"kubernetes|docker|swarm|container|containers|device|tablet|pi|raspberry|heroku|vercel|"
    r"netlify|digitalocean|hetzner|on-?premises?|host|node|nodes|platform)\b",
    re.IGNORECASE,
)
_DEPLOY = re.compile(
    r"\b(?:(?:is|are)\s+(?:deployed|hosted|installed|running)\s+(?:on|to|in|at|inside)|"
    r"(?:runs?|running)\s+(?:as\s+(?P<as>[^,]+?)\s+)?(?:on|in|inside|at)|"
    r"(?:is|are)\s+deployed\s+as\s+(?P<as2>[^,]+?)\s+(?:on|to|in))\s+",
    re.IGNORECASE,
)
_ALL_CONTAINERS = re.compile(
    r"^\s*(?:everything|all\s+(?:the\s+)?(?:containers|services|applications|components))\b",
    re.IGNORECASE,
)


@dataclass
class _NodeSpec:
    name: str
    technology: str | None
    provider: str | None


def _node_spec(phrase: str) -> _NodeSpec | None:
    phrase = _strip_articles(re.sub(r"^(?:single|dedicated|shared)\s+", "", _strip_articles(phrase), flags=re.I))
    phrase = re.split(r"\s+(?:at|for|with|that|which|where|behind|by)\s+", phrase)[0].strip(" .,")
    if not phrase:
        return None
    for pattern, provider, name, technology in _INFRA:
        if re.search(pattern, phrase, re.IGNORECASE):
            return _NodeSpec(name, technology, provider)
    for pattern, provider in _PROVIDERS:
        if re.fullmatch(rf"(?:{pattern})", phrase, re.IGNORECASE):
            return _NodeSpec(provider, provider, None)
    if not _INFRA_WORDS.search(phrase) and not re.match(r"[A-Z]", phrase):
        return None
    if len(phrase.split()) > 5:
        return None
    name = phrase[0].upper() + phrase[1:]
    return _NodeSpec(name, None, None)


def _deploy_clauses(sentence: str) -> list[str]:
    """Split coordinated deployment statements, keeping coordinated subjects together."""
    pieces = re.split(r",?\s+(?:while|whereas)\s+|;\s*|,\s+and\s+|\s+and\s+(?=the\s)", sentence)
    clauses: list[str] = []
    pending = ""
    for piece in pieces:
        piece = piece.strip()
        if not piece:
            continue
        if _DEPLOY.search(piece):
            clauses.append(f"{pending} and {piece}" if pending else piece)
            pending = ""
        else:
            pending = f"{pending} and {piece}" if pending else piece
    if pending and clauses:
        clauses[-1] = f"{clauses[-1]} and {pending}"
    return clauses


def _extract_deployment(sentences, index, model):
    """Returns a list of (chain_of_NodeSpec_outer_to_inner, [container_ids])."""
    containers = [e.id for e in model.elements if e.type == ElementType.CONTAINER]
    container_set = set(containers)
    results: list[tuple[list[_NodeSpec], list[str]]] = []
    for sentence in sentences:
        sentence = sentence.rstrip(".!? ")
        if _NEGATION.search(sentence):
            continue
        for clause in _deploy_clauses(sentence):
            match = _DEPLOY.search(clause)
            if not match:
                continue
            subject, obj = clause[:match.start()], clause[match.end():]
            if _ALL_CONTAINERS.match(subject):
                targets = list(containers)
            else:
                targets = [m[2] for m in index.find_all(subject) if m[2] in container_set]
                targets = list(dict.fromkeys(targets))
            if not targets:
                continue
            objects = [o for o in re.split(r"\s+and\s+", obj) if o.strip()]
            groups = [objects] if len(objects) != len(targets) or len(objects) == 1 else [[o] for o in objects]
            pairs = (list(zip(targets, groups)) if len(groups) == len(targets) and len(groups) > 1
                     else [(t, [obj]) for t in targets])
            for container_id, object_texts in pairs:
                for object_text in object_texts:
                    hops = re.split(r"\s+(?:hosted\s+)?(?:on|in|inside|within)\s+", object_text)
                    chain = [spec for spec in (_node_spec(h) for h in hops) if spec]
                    if chain:
                        results.append((list(reversed(chain)), [container_id]))
    return results


# --------------------------------------------------------------- assembly --

@dataclass
class EnrichmentStats:
    components_added: int = 0
    components_retyped: int = 0
    component_relationships_added: int = 0
    external_systems_added: int = 0
    deployment_nodes_added: int = 0
    deployment_assignments: int = 0

    def any(self) -> bool:
        return any(vars(self).values())


def enrich_architecture(model: ArchitectureModel) -> tuple[ArchitectureModel, EnrichmentStats]:
    """Adds components, component relationships and deployment nodes found in model.description."""
    stats = EnrichmentStats()
    text = model.description or ""
    sentences = split_sentences(text)
    elements = list(model.elements)
    relationships = list(model.relationships)
    used_ids = {e.id for e in elements} | {n.id for n in model.deployment_nodes}

    def new_id(prefix: str, name: str) -> str:
        base = f"{prefix}_{_slug(name)}"
        candidate, suffix = base, 2
        while candidate in used_ids:
            candidate, suffix = f"{base}_{suffix}", suffix + 1
        used_ids.add(candidate)
        return candidate

    # 1. Components
    index = _build_index(model)
    has_children = {e.parent_id for e in elements if e.parent_id}
    deployed = {c for node in model.deployment_nodes for c in node.container_ids}
    position = {e.id: i for i, e in enumerate(elements)}
    for name, container_id in _extract_components(sentences, index, model):
        known_id = index.names.get(_norm(name))
        if known_id is not None:
            # "The Booking API contains a Room Service" is explicit evidence that the
            # parser's container/person "Room Service" is a component of the Booking API.
            known = elements[position[known_id]]
            if (known.type in (ElementType.CONTAINER, ElementType.PERSON)
                    and known.id != container_id and known.id not in has_children
                    and known.id not in deployed
                    and _norm(known.name) == _norm(name)):
                elements[position[known_id]] = known.model_copy(update={
                    "type": ElementType.COMPONENT, "parent_id": container_id,
                    "technology": None if known.type == ElementType.PERSON else known.technology,
                    "description": "Component declared in the description (App V5 text rule; "
                                   f"the parser had typed it as {known.type.value})",
                })
                has_children.add(container_id)
                stats.components_retyped += 1
            continue
        element = ArchitectureElement(
            id=new_id("cmp", name), name=name, type=ElementType.COMPONENT,
            description="Component declared in the description (App V5 text rule)",
            parent_id=container_id,
        )
        elements.append(element)
        position[element.id] = len(elements) - 1
        index.add(name, element.id)
        has_children.add(container_id)
        stats.components_added += 1

    # 2. Relationships involving components
    model_so_far = model.model_copy(update={"elements": elements})
    index = _build_index(model_so_far)
    component_ids = {e.id for e in elements if e.type == ElementType.COMPONENT}
    main_system = next((e.id for e in elements if e.type == ElementType.SOFTWARE_SYSTEM
                        and (e.id == "system" or e.name == model.project_name)), None)
    existing = {(r.source_id, r.destination_id) for r in relationships}
    found, _ = _extract_relationships(sentences, index, model_so_far, component_ids)
    for source_id, destination_id, meaning in found:
        if destination_id.startswith("__new__:"):
            name = destination_id.split(":", 1)[1]
            if _norm(name) in index.names:
                destination_id = index.names[_norm(name)]
            else:
                is_store = bool(_DATASTORE.search(name)) and main_system is not None
                element = ArchitectureElement(
                    id=new_id("ext" if not is_store else "store", name), name=name,
                    type=ElementType.CONTAINER if is_store else ElementType.EXTERNAL_SYSTEM,
                    description=("Data store named in the description" if is_store
                                 else "External system named in the description"),
                    technology=name if is_store else None,
                    parent_id=main_system if is_store else None,
                )
                elements.append(element)
                index.add(name, element.id)
                destination_id = element.id
                stats.external_systems_added += 1
        if (source_id, destination_id) in existing or source_id == destination_id:
            continue
        existing.add((source_id, destination_id))
        relationships.append(ArchitectureRelationship(
            source_id=source_id, destination_id=destination_id, description=meaning,
        ))
        stats.component_relationships_added += 1

    # 3. Deployment nodes
    model_so_far = model.model_copy(update={"elements": elements})
    index = _build_index(model_so_far)
    nodes: dict[str, DeploymentNode] = {n.id: n for n in model.deployment_nodes}
    by_key: dict[tuple[str | None, str], str] = {
        (n.parent_id, n.name.casefold()): n.id for n in model.deployment_nodes
    }
    assigned = {c for n in model.deployment_nodes for c in n.container_ids}

    def ensure_node(name: str, technology: str | None, parent_id: str | None) -> str:
        key = (parent_id, name.casefold())
        if key not in by_key:
            node = DeploymentNode(id=new_id("node", name), name=name,
                                  technology=technology, parent_id=parent_id)
            nodes[node.id] = node
            by_key[key] = node.id
            stats.deployment_nodes_added += 1
        return by_key[key]

    for chain, container_ids in _extract_deployment(sentences, index, model_so_far):
        parent_id = None
        # Provider of the outermost managed service (EC2 -> Amazon Web Services).
        if chain[0].provider and chain[0].name != chain[0].provider:
            parent_id = ensure_node(chain[0].provider, chain[0].provider, None)
        for spec in chain:
            if parent_id is not None and nodes[parent_id].name.casefold() == spec.name.casefold():
                continue
            parent_id = ensure_node(spec.name, spec.technology, parent_id)
        for container_id in container_ids:
            if container_id in assigned:
                continue
            node = nodes[parent_id]
            nodes[parent_id] = node.model_copy(update={"container_ids": [*node.container_ids, container_id]})
            assigned.add(container_id)
            stats.deployment_assignments += 1

    enriched = ArchitectureModel(
        project_name=model.project_name, description=model.description,
        elements=elements, relationships=relationships,
        deployment_nodes=list(nodes.values()),
    )
    return enriched, stats


def enrichment_warnings(stats: EnrichmentStats) -> list[str]:
    if not stats.any():
        return []
    parts = []
    if stats.components_added or stats.components_retyped:
        parts.append(f"{stats.components_added + stats.components_retyped} component(s)")
    if stats.component_relationships_added:
        parts.append(f"{stats.component_relationships_added} component relationship(s)")
    if stats.deployment_nodes_added:
        parts.append(f"{stats.deployment_nodes_added} deployment node(s)")
    message = "App V5: " + ", ".join(parts) if parts else "App V5"
    warnings = [message + " were extracted with explicit text rules (Component/Deployment views); "
                "review them, they are not DeBERTa predictions."]
    if stats.components_retyped:
        warnings.append(
            f"App V5: {stats.components_retyped} element(s) typed by the parser as container/person "
            "were re-typed as components because the description declares them inside a container."
        )
    return warnings
