"""Deterministic rule-based demonstration, NOT an AI or general NLP parser."""
import re
from dataclasses import dataclass

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    ElementType,
)


@dataclass
class ParseResult:
    model: ArchitectureModel
    warnings: list[str]
    metadata: dict[str, object] | None = None
    raw_output: str | None = None


class RuleBasedArchitectureParser:
    """Recognizes explicit vocabulary and creates only supported model elements."""

    def parse(self, description: str) -> ParseResult:
        if not isinstance(description, str) or not description.strip():
            raise ValueError("Description cannot be blank")
        text = description.strip()
        elements: list[ArchitectureElement] = []
        relationships: list[ArchitectureRelationship] = []
        warnings: list[str] = []

        def has(pattern: str) -> bool:
            return re.search(pattern, text, re.IGNORECASE) is not None

        system_match = re.search(
            r"\b(?:an?\s+|the\s+)?([A-Za-z][A-Za-z\s-]{1,65}?)\s+system\b",
            text, re.IGNORECASE,
        )
        system_id: str | None = None
        project_name = "Unidentified Architecture"
        if system_match:
            # Restrict to the final few words before 'system', so introductory
            # articles/sentences are not accidentally turned into system names.
            name_words = system_match.group(1).strip().split()
            project_name = " ".join(name_words[-3:]).title() + " System"
            system_id = "system"
            elements.append(ArchitectureElement(
                id=system_id, name=project_name, type=ElementType.SOFTWARE_SYSTEM,
                description="Software system explicitly named in the description",
            ))
        else:
            warnings.append("No explicitly named software system was recognized.")

        actor_id = None
        if has(r"\b(customers?|clients?)\b"):
            actor_id = "customer"
            elements.append(ArchitectureElement(
                id=actor_id, name="Customer", type=ElementType.PERSON,
                description="Person mentioned in the architecture description",
            ))
        elif has(r"\b(admins?|administrators?)\b"):
            actor_id = "administrator"
            elements.append(ArchitectureElement(
                id=actor_id, name="Administrator", type=ElementType.PERSON,
                description="Person mentioned in the architecture description",
            ))

        frontend = None
        if has(r"\breact\b") and has(r"\b(front[ -]?end|web\s+(?:app|application|ui))\b"):
            frontend = "frontend"
            elements.append(ArchitectureElement(
                id=frontend, name="React Frontend", type=ElementType.CONTAINER,
                description="Web frontend", technology="React", parent_id=system_id,
            ))

        backend = None
        if has(r"\bspring[ -]?boot\b"):
            backend = "backend"
            elements.append(ArchitectureElement(
                id=backend, name="Spring Boot Backend", type=ElementType.CONTAINER,
                description="Backend application", technology="Spring Boot", parent_id=system_id,
            ))
        elif has(r"\bfastapi\b"):
            backend = "backend"
            elements.append(ArchitectureElement(
                id=backend, name="FastAPI Backend", type=ElementType.CONTAINER,
                description="Backend application", technology="FastAPI", parent_id=system_id,
            ))

        database = None
        if has(r"\bpostgres(?:ql)?\b"):
            database = "database"
            elements.append(ArchitectureElement(
                id=database, name="PostgreSQL Database", type=ElementType.CONTAINER,
                description="Persistent data storage", technology="PostgreSQL", parent_id=system_id,
            ))

        external = None
        if has(r"\bstripe\b"):
            external = "stripe"
            elements.append(ArchitectureElement(
                id=external, name="Stripe", type=ElementType.EXTERNAL_SYSTEM,
                description="External payments provider", technology="Stripe",
            ))

        def link(source: str | None, dest: str | None, meaning: str, tech: str | None = None):
            if source and dest:
                relationships.append(ArchitectureRelationship(
                    source_id=source, destination_id=dest,
                    description=meaning, technology=tech,
                ))

        if actor_id and has(r"\b(uses?|allows?|reserv(?:e|es|ations?)|books?|access(?:es)?)\b"):
            link(actor_id, frontend or system_id, "Uses")
        if frontend and backend and has(r"\b(communicat(?:es?|ing)|calls?|connects?|requests?)\b"):
            link(frontend, backend, "Calls API", "HTTP/REST" if has(r"\brest\b") else None)
        if backend and database and has(r"\b(stor(?:e|es|ing)|persist(?:s|ing)?|reads?|writes?)\b"):
            link(backend, database, "Stores or retrieves data")
        if backend and external and has(r"\b(payments?|process(?:es|ing)?|uses?)\b"):
            link(backend, external, "Processes payments")

        if len(elements) < 2:
            warnings.append("Insufficient recognizable architectural information; please name a system, actor or supported technology.")
        if not relationships:
            warnings.append("No relationships could be established from explicit wording.")
        if any(e.type == ElementType.CONTAINER and e.parent_id is None for e in elements):
            warnings.append("Some containers have no named parent system; specify the system name.")
        warnings.append("Rule-based demonstration only; output is not AI-generated and may be incomplete.")
        return ParseResult(
            model=ArchitectureModel(
                project_name=project_name, description=text,
                elements=elements, relationships=relationships,
            ), warnings=warnings,
        )
