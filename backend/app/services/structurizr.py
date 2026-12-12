import re

from app.models.architecture import ArchitectureElement, ArchitectureModel, ElementType
from app.services.validation import ArchitectureModelValidator
from app.services.views import C4ViewExtractor


class StructurizrDSLGenerator:
    """Generates a Structurizr workspace and its C4 views from one architecture model."""

    def __init__(self, validator: ArchitectureModelValidator | None = None):
        self.validator = validator or ArchitectureModelValidator()

    def generate(self, model: ArchitectureModel) -> str:
        self.validator.validate_or_raise(model)
        identifiers = self._identifiers(model.elements)
        children: dict[str | None, list[ArchitectureElement]] = {}
        for element in model.elements:
            children.setdefault(element.parent_id, []).append(element)

        lines = [
            f'workspace "{self._escape(model.project_name)}" '
            f'"{self._escape(model.description)}" {{',
            "    model {",
        ]
        for element in model.elements:
            if element.parent_id is None:
                self._emit_element(lines, element, children, identifiers, depth=2)
        for relationship in model.relationships:
            source = identifiers[relationship.source_id]
            destination = identifiers[relationship.destination_id]
            description = self._escape(relationship.description)
            technology = (
                f' "{self._escape(relationship.technology)}"'
                if relationship.technology
                else ""
            )
            lines.append(
                f'        {source} -> {destination} "{description}"{technology}'
            )
        if any(node.container_ids for node in model.deployment_nodes):
            lines.append('        deploymentEnvironment "Production" {')
            self._emit_deployment(lines, model, identifiers, parent_id=None, depth=3)
            lines.append("        }")
        lines.extend(["    }"])

        main_system = C4ViewExtractor.select_main_system(model)
        if main_system is not None:
            system_identifier = identifiers[main_system.id]
            lines.extend(
                [
                    "    views {",
                    f'        systemContext {system_identifier} "SystemContext" {{',
                    "            include *",
                    "            autolayout lr",
                    "        }",
                    f'        container {system_identifier} "Containers" {{',
                    "            include *",
                    "            autolayout lr",
                    "        }",
                ]
            )
            for element in model.elements:
                has_components = any(
                    child.type == ElementType.COMPONENT and child.parent_id == element.id
                    for child in model.elements
                )
                if element.type == ElementType.CONTAINER and has_components:
                    key = f"Components_{identifiers[element.id][2:]}"
                    lines.extend(
                        [
                            f'        component {identifiers[element.id]} "{key}" {{',
                            "            include *",
                            "            autolayout lr",
                            "        }",
                        ]
                    )
            if any(node.container_ids for node in model.deployment_nodes):
                lines.extend(
                    [
                        f'        deployment {system_identifier} "Production" "Deployment" {{',
                        "            include *",
                        "            autolayout lr",
                        "        }",
                    ]
                )
            lines.append("    }")
        lines.append("}")
        return "\n".join(lines) + "\n"

    @classmethod
    def _emit_element(
        cls,
        lines: list[str],
        element: ArchitectureElement,
        children: dict[str | None, list[ArchitectureElement]],
        identifiers: dict[str, str],
        depth: int,
    ) -> None:
        indent = "    " * depth
        identifier = identifiers[element.id]
        name = f'"{cls._escape(element.name)}"'
        description = f'"{cls._escape(element.description)}"'
        if element.type == ElementType.PERSON:
            declaration = f"{identifier} = person {name} {description}"
        elif element.type in (ElementType.SOFTWARE_SYSTEM, ElementType.EXTERNAL_SYSTEM):
            declaration = f"{identifier} = softwareSystem {name} {description}"
        elif element.type == ElementType.CONTAINER:
            declaration = f"{identifier} = container {name} {description}"
        elif element.type == ElementType.COMPONENT:
            declaration = f"{identifier} = component {name} {description}"
        else:
            raise ValueError(f"Unsupported architectural element type: {element.type!r}")

        technology = f' "{cls._escape(element.technology)}"' if element.technology else ""
        if technology and element.type in (ElementType.CONTAINER, ElementType.COMPONENT):
            declaration += technology
        element_children = children.get(element.id, [])
        needs_body = bool(element_children) or element.type == ElementType.EXTERNAL_SYSTEM
        if needs_body:
            lines.append(f"{indent}{declaration} {{")
            if element.type == ElementType.EXTERNAL_SYSTEM:
                lines.append(f'{indent}    tags "External"')
            for child in element_children:
                cls._emit_element(lines, child, children, identifiers, depth + 1)
            lines.append(f"{indent}}}")
        else:
            lines.append(f"{indent}{declaration}")

    @classmethod
    def _emit_deployment(
        cls,
        lines: list[str],
        model: ArchitectureModel,
        identifiers: dict[str, str],
        parent_id: str | None,
        depth: int,
    ) -> None:
        """Nested deploymentNode blocks with one containerInstance per deployed container."""
        indent = "    " * depth
        for node in model.deployment_nodes:
            if node.parent_id != parent_id or not cls._deploys_anything(model, node.id):
                continue
            technology = cls._escape(node.technology or "")
            lines.append(
                f'{indent}deploymentNode "{cls._escape(node.name)}" '
                f'"{cls._escape(node.description)}" "{technology}" {{'
            )
            cls._emit_deployment(lines, model, identifiers, node.id, depth + 1)
            for container_id in node.container_ids:
                lines.append(f"{indent}    containerInstance {identifiers[container_id]}")
            lines.append(f"{indent}}}")

    @staticmethod
    def _deploys_anything(model: ArchitectureModel, node_id: str) -> bool:
        children = {node_id}
        changed = True
        while changed:
            changed = False
            for node in model.deployment_nodes:
                if node.parent_id in children and node.id not in children:
                    children.add(node.id)
                    changed = True
        return any(
            node.container_ids for node in model.deployment_nodes if node.id in children
        )

    @staticmethod
    def _identifiers(elements: list[ArchitectureElement]) -> dict[str, str]:
        identifiers: dict[str, str] = {}
        used: set[str] = set()
        for element in elements:
            base = re.sub(r"[^A-Za-z0-9_]", "_", element.id)
            if not base or not re.match(r"[A-Za-z_]", base):
                base = f"id_{base}"
            base = f"e_{base}"
            identifier = base
            suffix = 2
            while identifier in used:
                identifier = f"{base}_{suffix}"
                suffix += 1
            identifiers[element.id] = identifier
            used.add(identifier)
        return identifiers

    @staticmethod
    def _escape(value: str) -> str:
        return (
            value.replace("\\", "\\\\")
            .replace('"', '\\"')
            .replace("\r", "\\r")
            .replace("\n", "\\n")
            .replace("\t", "\\t")
        )
