"""Apply a visual change to the authored DSL while retaining unrelated source text."""

import re
from collections import defaultdict

from app.models.architecture import ArchitectureElement, ArchitectureRelationship, ElementType
from app.models.diagram_edit import (
    DiagramEdit,
    RemoveNode,
    RemoveRelationship,
    SaveDeployment,
    SaveElement,
    SaveRelationship,
)
from app.services.dsl_parser import Statement, StructurizrDslParser
from app.services.structurizr import StructurizrDSLGenerator


class DslEditor:
    def __init__(self, source: str):
        self.parser = StructurizrDslParser()
        self.workspace = self.parser.parse(source)
        self.lines = source.split("\n")
        self.cr = "\r" if source.split("\n", 1)[0].endswith("\r") else ""
        self.insertions: dict[int, list[str]] = defaultdict(list)
        self.removed: set[int] = set()

    def apply(self, edit: DiagramEdit) -> str:
        if isinstance(edit, SaveElement):
            self._save_element(edit)
        elif isinstance(edit, SaveDeployment):
            self._save_deployment(edit)
        elif isinstance(edit, SaveRelationship):
            self._save_relationship(edit)
        elif isinstance(edit, RemoveRelationship):
            self._remove(self._relationship(edit.relationship))
        else:
            self._remove_node(edit)

        lines = []
        for index, line in enumerate(self.lines):
            lines.extend(self.insertions[index])
            if index not in self.removed:
                lines.append(line)
        return "\n".join(lines)

    def _save_element(self, edit: SaveElement) -> None:
        elements = self.parser.element_statements
        if edit.id is not None and edit.id not in elements:
            raise ValueError(f"Unknown element '{edit.id}'.")
        if edit.parent_id is not None and edit.parent_id not in elements:
            raise ValueError(f"Unknown parent '{edit.parent_id}'.")

        identifier = edit.id or self._identifier(edit.name)
        element = ArchitectureElement(
            id=identifier, name=edit.name, description=edit.description, technology=edit.technology,
            type=edit.type, parent_id=edit.parent_id,
        )
        header = StructurizrDSLGenerator.element_declaration(element, identifier)
        if edit.technology and edit.type not in (ElementType.CONTAINER, ElementType.COMPONENT):
            raise ValueError("Element technologies can be set on containers and components.")
        if edit.id is not None:
            current = self.parser.elements[edit.id]
            if (current.type, current.parent_id) != (edit.type, edit.parent_id):
                raise ValueError("Change element type and ownership in the DSL editor.")
            self._replace_header(elements[edit.id], header)
            return

        parent = elements[edit.parent_id] if edit.parent_id else self.parser.model_block
        declaration = [header]
        if edit.type == ElementType.EXTERNAL_SYSTEM:
            declaration = [f"{header} {{", '    tags "External"', "}"]
        if parent is self.parser.model_block:
            # Keep new top-level declarations before any relationships or placements.
            statement = next((child for child in parent.body or [] if child.tokens[1:2] != ["="]), None)
            index = (statement.line if statement else parent.end_line) - 1
            self._insert(index, self._child_indent(parent), declaration)
        else:
            self._append(parent, declaration)

        if edit.type == ElementType.COMPONENT and f"component:{edit.parent_id}" not in self.workspace.view_keys:
            self._add_views([f"component {edit.parent_id}"])
        if edit.type == ElementType.SOFTWARE_SYSTEM and not any(
            entry.type == ElementType.SOFTWARE_SYSTEM for entry in self.workspace.model.elements
        ):
            self._add_views([f"systemContext {identifier}", f"container {identifier}"])

    def _save_relationship(self, edit: SaveRelationship) -> None:
        relationship = edit.relationship
        if relationship.source_id == relationship.destination_id:
            raise ValueError("Select two different elements for a relationship.")
        source = self.parser.element_statements.get(relationship.source_id)
        target = self.parser.element_statements.get(relationship.destination_id)
        if source is None or target is None:
            raise ValueError("Relationship endpoints must be existing elements.")
        quote = StructurizrDSLGenerator.quote
        declaration = f"{relationship.source_id} -> {relationship.destination_id} {quote(relationship.description)}"
        if relationship.technology:
            declaration += f" {quote(relationship.technology)}"
        if edit.previous is not None:
            previous = self._relationship(edit.previous)
            if max(source.line, target.line) < previous.line:
                self._replace_header(previous, declaration)
                return
            self._remove(previous)
        self._append(self.parser.model_block, [declaration])

    def _save_deployment(self, edit: SaveDeployment) -> None:
        statements = self.parser.deployment_statements
        if edit.id is not None and edit.id not in statements:
            raise ValueError(f"Unknown deployment node '{edit.id}'.")
        if edit.parent_id is not None and edit.parent_id not in statements:
            raise ValueError(f"Unknown deployment parent '{edit.parent_id}'.")
        desired = set(edit.container_ids)
        deployed_system = self.workspace.deployment_system_id
        for identifier in desired:
            element = self.parser.elements.get(identifier)
            if element is None or element.type != ElementType.CONTAINER:
                raise ValueError(f"'{identifier}' must reference a container.")
            if deployed_system is not None and element.parent_id != deployed_system:
                raise ValueError("The container is outside the Deployment view's software system.")

        existing = set()
        for node_id, placement in self._placements():
            container = placement.tokens[1]
            if node_id == edit.id and container in desired:
                existing.add(container)
            elif node_id == edit.id or container in desired:
                self._remove(placement)
        placements = [f"containerInstance {identifier}" for identifier in dict.fromkeys(edit.container_ids)
                      if identifier not in existing]

        quote = StructurizrDSLGenerator.quote
        header = f"deploymentNode {quote(edit.name)} {quote(edit.description)} {quote(edit.technology or '')}"
        environment = self.parser.environment or "Unspecified"
        if edit.id is not None:
            current = next(node for node in self.parser.nodes if node.id == edit.id)
            if edit.parent_id != current.parent_id:
                raise ValueError("Change deployment node ownership in the DSL editor.")
            statement = statements[edit.id]
            if statement.tokens[1:2] == ["="]:
                header = f"{edit.id} = {header}"
            self._replace_header(statement, header)
            self._append(statement, placements)
        else:
            identifier = self._identifier(edit.name)
            declaration = [f"{identifier} = {header} {{", *(f"    {line}" for line in placements), "}"]
            parent = statements[edit.parent_id] if edit.parent_id else self.parser.environment_block
            if parent is None:
                self._append(self.parser.model_block, [f"deploymentEnvironment {quote(environment)} {{",
                                                       *(f"    {line}" for line in declaration), "}"])
            else:
                self._append(parent, declaration)

        if "deployment" not in self.workspace.view_keys:
            self._add_views([f"deployment * {quote(environment)}"])

    def _remove_node(self, edit: RemoveNode) -> None:
        if edit.kind == "remove_deployment":
            statement = self.parser.deployment_statements.get(edit.id)
            if statement is None:
                raise ValueError(f"Unknown deployment node '{edit.id}'.")
            self._remove(statement)
            return

        statement = self.parser.element_statements.get(edit.id)
        if statement is None:
            raise ValueError(f"Unknown element '{edit.id}'.")
        removed = {
            identifier for identifier, declaration in self.parser.element_statements.items()
            if statement.line <= declaration.line <= statement.end_line
        }
        self._remove(statement)
        for (source, target, _), relation in self.parser.relationship_statements.items():
            if source in removed or target in removed:
                self._remove(relation)
        for _, placement in self._placements():
            if placement.tokens[1] in removed:
                self._remove(placement)
        for view in self.parser.view_statements.values():
            if view.tokens[1] in removed:
                self._remove(view)

    def _relationship(self, relationship: ArchitectureRelationship) -> Statement:
        key = (relationship.source_id, relationship.destination_id, relationship.description)
        statement = self.parser.relationship_statements.get(key)
        if statement is None:
            raise ValueError("The selected relationship is missing from the DSL.")
        return statement

    def _placements(self):
        for node_id, node in self.parser.deployment_statements.items():
            for child in node.body or []:
                if child.keyword == "containerinstance":
                    yield node_id, child

    def _identifier(self, name: str) -> str:
        base = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "element"
        identifier = f"e_{base}"
        used = self.parser.element_statements.keys() | self.parser.deployment_statements.keys()
        index = 2
        while identifier in used:
            identifier = f"e_{base}_{index}"
            index += 1
        return identifier

    def _add_views(self, headers: list[str]) -> None:
        lines = [line for header in headers for line in (f"{header} {{", "    include *", "    autoLayout lr", "}")]
        if self.parser.views_block is not None:
            self._append(self.parser.views_block, lines)
        else:
            self._append(self.parser.workspace_block, ["views {", *(f"    {line}" for line in lines), "}"])

    def _indent(self, statement: Statement) -> str:
        line = self.lines[statement.line - 1]
        return line[:len(line) - len(line.lstrip())]

    def _child_indent(self, statement: Statement) -> str:
        return self._indent(statement.body[0]) if statement.body else self._indent(statement) + "    "

    def _insert(self, index: int, indent: str, lines: list[str]) -> None:
        self.insertions[index].extend(f"{indent}{line}{self.cr}" for line in lines)

    def _append(self, statement: Statement, lines: list[str]) -> None:
        if not lines:
            return
        if statement.body is None:
            self.lines[statement.line - 1] = self.lines[statement.line - 1].rstrip() + " {" + self.cr
            self._insert(statement.end_line, self._child_indent(statement), lines)
            self._insert(statement.end_line, self._indent(statement), ["}"])
        else:
            self._insert(statement.end_line - 1, self._child_indent(statement), lines)

    def _replace_header(self, statement: Statement, header: str) -> None:
        block = " {" if statement.body is not None else ""
        self.lines[statement.line - 1] = f"{self._indent(statement)}{header}{block}{self.cr}"

    def _remove(self, statement: Statement) -> None:
        self.removed.update(range(statement.line - 1, statement.end_line))
