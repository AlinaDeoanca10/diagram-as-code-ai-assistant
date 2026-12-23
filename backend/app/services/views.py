from collections import defaultdict
from collections.abc import Callable

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    ElementType,
)
from app.models.views import ArchitectureView, ViewEdge, ViewGroup, ViewNode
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

        views = {
            "context": ArchitectureView(
                view_type="context",
                scope_id=main_system.id,
                nodes=[self._node(element) for element in context_nodes],
                edges=context_edges,
            ),
            "container": ArchitectureView(
                view_type="container",
                scope_id=main_system.id,
                nodes=[self._node(element) for element in container_nodes],
                edges=container_edges,
            ),
        }
        for container in model.elements:
            if container.type != ElementType.CONTAINER:
                continue
            component_view = self._component_view(model, elements, container, main_system.id)
            if component_view is not None:
                views[f"component:{container.id}"] = component_view
        deployment_view = self._deployment_view(model, elements, main_system.id)
        if deployment_view is not None:
            views["deployment"] = deployment_view
        return views

    def _component_view(
        self,
        model: ArchitectureModel,
        elements: dict[str, ArchitectureElement],
        container: ArchitectureElement,
        main_system_id: str,
    ) -> ArchitectureView | None:
        """C4 Component view: the components of one container and their direct neighbours."""
        components = [
            element for element in model.elements
            if element.type == ElementType.COMPONENT and element.parent_id == container.id
        ]
        if not components:
            return None
        inside = {component.id for component in components}

        def endpoint(element: ArchitectureElement) -> str | None:
            if element.id in inside:
                return element.id
            if element.type == ElementType.COMPONENT:
                return self._container_endpoint(element, elements, main_system_id)
            if element.id == container.id:
                return None
            return self._container_endpoint(element, elements, main_system_id)

        neighbour_ids: set[str] = set()
        for relationship in model.relationships:
            source = elements[relationship.source_id]
            destination = elements[relationship.destination_id]
            if source.id in inside or destination.id in inside:
                for item in (source, destination):
                    projected = endpoint(item)
                    if projected is not None and projected not in inside:
                        neighbour_ids.add(projected)
        allowed = inside | neighbour_ids
        edges = [
            edge for edge in self._project_relationships(
                model.relationships, elements, endpoint, allowed,
            )
            if edge.source_id in inside or edge.destination_id in inside
        ]
        nodes = [
            self._node(component).model_copy(update={"group_id": container.id})
            for component in components
        ] + [self._node(elements[node_id]) for node_id in sorted(neighbour_ids)]
        return ArchitectureView(
            view_type="component",
            title=f"Component: {container.name}",
            scope_id=container.id,
            nodes=nodes,
            edges=edges,
            groups=[ViewGroup(
                id=container.id, name=container.name, kind="container",
                technology=container.technology,
            )],
        )

    def _deployment_view(
        self,
        model: ArchitectureModel,
        elements: dict[str, ArchitectureElement],
        main_system_id: str,
    ) -> ArchitectureView | None:
        """C4 Deployment view: deployment nodes (nested) and the containers deployed on them."""
        placement: dict[str, str] = {}
        for node in model.deployment_nodes:
            for container_id in node.container_ids:
                placement.setdefault(container_id, node.id)
        if not placement:
            return None
        used_groups: set[str] = set()
        by_id = {node.id: node for node in model.deployment_nodes}
        for node_id in placement.values():
            current = by_id.get(node_id)
            while current is not None and current.id not in used_groups:
                used_groups.add(current.id)
                current = by_id.get(current.parent_id) if current.parent_id else None
        nodes = [
            self._node(elements[container_id]).model_copy(update={"group_id": node_id})
            for container_id, node_id in placement.items()
        ]
        edges = self._project_relationships(
            model.relationships,
            elements,
            lambda element: self._container_endpoint(element, elements, main_system_id),
            set(placement),
        )
        groups = [
            ViewGroup(
                id=node.id, name=node.name, kind="deployment_node",
                technology=node.technology, parent_id=node.parent_id,
            )
            for node in model.deployment_nodes if node.id in used_groups
        ]
        return ArchitectureView(
            view_type="deployment", title="Deployment", scope_id=main_system_id,
            nodes=nodes, edges=edges, groups=groups,
        )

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
                    relationships=relations,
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
