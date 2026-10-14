from collections import defaultdict
from collections.abc import Callable

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    ElementType,
)
from app.models.views import ArchitectureView, ViewEdge, ViewNode
from app.services.validation import ArchitectureModelValidator


class C4ViewExtractor:
    """Projects one validated architecture model into consistent C4 views."""

    def __init__(self, validator: ArchitectureModelValidator | None = None):
        self.validator = validator or ArchitectureModelValidator()

    def extract(self, model: ArchitectureModel) -> dict[str, ArchitectureView]:
        self.validator.validate_or_raise(model)
        elements = {element.id: element for element in model.elements}
        main_system = self.select_main_system(model)
        if main_system is None:
            return {
                "context": ArchitectureView(view_type="context", nodes=[], edges=[]),
                "container": ArchitectureView(view_type="container", nodes=[], edges=[]),
            }

        context_nodes = [
            element
            for element in model.elements
            if element.type in (
                ElementType.PERSON,
                ElementType.SOFTWARE_SYSTEM,
                ElementType.EXTERNAL_SYSTEM,
            )
        ]
        context_edges = self._project_relationships(
            model.relationships,
            elements,
            lambda element: self._context_endpoint(element, elements),
            {element.id for element in context_nodes},
        )

        container_nodes = [
            element
            for element in model.elements
            if element.type in (ElementType.PERSON, ElementType.EXTERNAL_SYSTEM)
            or (
                element.type == ElementType.SOFTWARE_SYSTEM
                and element.id != main_system.id
            )
            or (
                element.type == ElementType.CONTAINER
                and element.parent_id == main_system.id
            )
        ]
        def container_endpoint(element: ArchitectureElement) -> str | None:
            return self._container_endpoint(element, elements, main_system.id)

        container_node_ids = {element.id for element in container_nodes}
        for relationship in model.relationships:
            for endpoint_id in (relationship.source_id, relationship.destination_id):
                endpoint = elements[endpoint_id]
                projected_id = container_endpoint(endpoint)
                if projected_id == main_system.id:
                    container_node_ids.add(main_system.id)
        container_edges = self._project_relationships(
            model.relationships,
            elements,
            container_endpoint,
            container_node_ids,
        )
        if main_system.id in container_node_ids:
            container_nodes.append(main_system)

        return {
            "context": ArchitectureView(
                view_type="context",
                nodes=[self._node(element) for element in context_nodes],
                edges=context_edges,
            ),
            "container": ArchitectureView(
                view_type="container",
                nodes=[self._node(element) for element in container_nodes],
                edges=container_edges,
            ),
        }

    @staticmethod
    def select_main_system(model: ArchitectureModel) -> ArchitectureElement | None:
        systems = [
            element
            for element in model.elements
            if element.type == ElementType.SOFTWARE_SYSTEM
        ]
        if not systems:
            return None
        preferred = [
            system
            for system in systems
            if system.id == "system" or system.name == model.project_name
        ]
        if len(preferred) == 1:
            return preferred[0]
        if len(preferred) > 1:
            raise ValueError("Architecture has more than one possible main software system.")
        if len(systems) == 1:
            return systems[0]
        raise ValueError(
            "Architecture has multiple software systems and no unambiguous main system."
        )

    @staticmethod
    def _context_endpoint(
        element: ArchitectureElement,
        elements: dict[str, ArchitectureElement],
    ) -> str | None:
        if element.type in (
            ElementType.PERSON,
            ElementType.SOFTWARE_SYSTEM,
            ElementType.EXTERNAL_SYSTEM,
        ):
            return element.id
        current = element
        while current.type not in (ElementType.SOFTWARE_SYSTEM, ElementType.EXTERNAL_SYSTEM):
            if current.parent_id is None:
                return None
            current = elements[current.parent_id]
        return current.id

    @staticmethod
    def _container_endpoint(
        element: ArchitectureElement,
        elements: dict[str, ArchitectureElement],
        main_system_id: str,
    ) -> str | None:
        if element.type in (
            ElementType.PERSON,
            ElementType.SOFTWARE_SYSTEM,
            ElementType.EXTERNAL_SYSTEM,
        ):
            return element.id
        current = element
        while current.type == ElementType.COMPONENT:
            if current.parent_id is None:
                return None
            current = elements[current.parent_id]
        if current.type == ElementType.CONTAINER:
            return current.id
        if current.type == ElementType.SOFTWARE_SYSTEM and current.id == main_system_id:
            return current.id
        return None

    @staticmethod
    def _project_relationships(
        relationships: list[ArchitectureRelationship],
        elements: dict[str, ArchitectureElement],
        project_endpoint: Callable[[ArchitectureElement], str | None],
        allowed_node_ids: set[str],
    ) -> list[ViewEdge]:
        grouped: dict[tuple[str, str], list[ArchitectureRelationship]] = defaultdict(list)
        for relationship in relationships:
            source = project_endpoint(elements[relationship.source_id])
            destination = project_endpoint(elements[relationship.destination_id])
            if (
                source is None
                or destination is None
                or source == destination
                or source not in allowed_node_ids
                or destination not in allowed_node_ids
            ):
                continue
            grouped[(source, destination)].append(relationship)

        edges = []
        for (source, destination), relations in grouped.items():
            descriptions = list(dict.fromkeys(rel.description for rel in relations))
            technologies = list(
                dict.fromkeys(rel.technology for rel in relations if rel.technology)
            )
            edges.append(
                ViewEdge(
                    source_id=source,
                    destination_id=destination,
                    description="; ".join(descriptions),
                    technology=", ".join(technologies) or None,
                )
            )
        return edges

    @staticmethod
    def _node(element: ArchitectureElement) -> ViewNode:
        return ViewNode(
            id=element.id,
            name=element.name,
            type=element.type,
            description=element.description,
            technology=element.technology,
        )
