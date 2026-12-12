from collections.abc import Iterable

from app.models.architecture import ArchitectureModel, ElementType


class ArchitectureValidationError(ValueError):
    def __init__(self, errors: Iterable[str]):
        self.errors = list(errors)
        super().__init__("; ".join(self.errors))


class ArchitectureModelValidator:
    """Validates relationships and hierarchy rules beyond Pydantic's field checks."""

    _ALLOWED_PARENTS = {
        ElementType.PERSON: None,
        ElementType.SOFTWARE_SYSTEM: None,
        ElementType.EXTERNAL_SYSTEM: None,
        ElementType.CONTAINER: ElementType.SOFTWARE_SYSTEM,
        ElementType.COMPONENT: ElementType.CONTAINER,
    }

    def validate(self, model: ArchitectureModel) -> list[str]:
        errors: list[str] = []
        elements_by_id = {}

        for element in model.elements:
            if not isinstance(element.type, ElementType):
                errors.append(f"Element '{element.id}' has unsupported type '{element.type}'.")
                continue
            if element.id in elements_by_id:
                errors.append(f"Duplicate element ID '{element.id}'.")
            else:
                elements_by_id[element.id] = element

        for element in model.elements:
            if not isinstance(element.type, ElementType):
                continue
            expected_parent = self._ALLOWED_PARENTS[element.type]
            if expected_parent is None:
                if element.parent_id is not None:
                    errors.append(
                        f"{element.type.value} element '{element.id}' cannot have a parent."
                    )
                continue
            if element.parent_id is None:
                errors.append(
                    f"{element.type.value} element '{element.id}' must belong to a "
                    f"{expected_parent.value}."
                )
                continue
            parent = elements_by_id.get(element.parent_id)
            if parent is None:
                errors.append(
                    f"Element '{element.id}' references missing parent '{element.parent_id}'."
                )
            elif not isinstance(parent.type, ElementType):
                errors.append(
                    f"Parent '{element.parent_id}' has unsupported type '{parent.type}'."
                )
            elif parent.type != expected_parent:
                errors.append(
                    f"{element.type.value} element '{element.id}' must have a "
                    f"{expected_parent.value} parent; '{element.parent_id}' is "
                    f"{parent.type.value}."
                )

        errors.extend(self._hierarchy_cycle_errors(model))
        errors.extend(self._deployment_errors(model, elements_by_id))
        element_ids = set(elements_by_id)
        for relationship in model.relationships:
            if relationship.source_id not in element_ids:
                errors.append(
                    f"Relationship source '{relationship.source_id}' does not exist."
                )
            if relationship.destination_id not in element_ids:
                errors.append(
                    f"Relationship destination '{relationship.destination_id}' does not exist."
                )
        return errors

    def validate_or_raise(self, model: ArchitectureModel) -> None:
        errors = self.validate(model)
        if errors:
            raise ArchitectureValidationError(errors)

    @staticmethod
    def _deployment_errors(model: ArchitectureModel, elements_by_id: dict) -> list[str]:
        errors: list[str] = []
        nodes = {node.id: node for node in model.deployment_nodes}
        for node in model.deployment_nodes:
            if node.parent_id is not None and node.parent_id not in nodes:
                errors.append(
                    f"Deployment node '{node.id}' references missing parent '{node.parent_id}'."
                )
            for container_id in node.container_ids:
                element = elements_by_id.get(container_id)
                if element is None or element.type != ElementType.CONTAINER:
                    errors.append(
                        f"Deployment node '{node.id}' can only host containers; "
                        f"'{container_id}' is not a container."
                    )
            seen: set[str] = set()
            current = node
            while current is not None and current.parent_id is not None:
                if current.id in seen:
                    errors.append(f"Deployment node cycle detected at '{node.id}'.")
                    break
                seen.add(current.id)
                current = nodes.get(current.parent_id)
        return errors

    @staticmethod
    def _hierarchy_cycle_errors(model: ArchitectureModel) -> list[str]:
        parents = {element.id: element.parent_id for element in model.elements}
        reported: set[tuple[str, ...]] = set()
        errors: list[str] = []

        for element_id in parents:
            path: list[str] = []
            positions: dict[str, int] = {}
            current = element_id
            while current in parents and parents[current] is not None:
                if current in positions:
                    cycle = tuple(path[positions[current]:])
                    canonical = tuple(sorted(cycle))
                    if canonical not in reported:
                        reported.add(canonical)
                        errors.append(
                            "Hierarchical parent cycle detected: "
                            + " -> ".join((*cycle, cycle[0]))
                            + "."
                        )
                    break
                positions[current] = len(path)
                path.append(current)
                current = parents[current]
        return errors
