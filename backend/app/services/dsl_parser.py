"""Read the self-contained Structurizr DSL subset used by the architecture editor."""

import re
from dataclasses import dataclass, field
from urllib.parse import quote

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    DeploymentNode,
    ElementType,
)


class DslError(ValueError):
    def __init__(self, line: int, message: str):
        super().__init__(message)
        self.line = line


@dataclass
class Statement:
    line: int
    tokens: list[str]
    body: list["Statement"] | None = None
    end_line: int = 0

    @property
    def keyword(self) -> str:
        return self.tokens[0].lower()

    def check(self, minimum: int, maximum: int, *, block: bool | None = None) -> None:
        if not minimum <= len(self.tokens) <= maximum:
            raise DslError(self.line, f"Wrong number of arguments for '{self.tokens[0]}'.")
        if block is not None and (self.body is not None) != block:
            message = "requires a block" if block else "cannot have a block"
            raise DslError(self.line, f"'{self.tokens[0]}' {message}.")


_TOKEN = re.compile(r'"(?:[^"\\]|\\.)*"|[^\s"{}=]+|[{}=]')
_IDENTIFIER = re.compile(r"[A-Za-z0-9_]+")
_VIEW_KEY = re.compile(r"[A-Za-z0-9_-]+")
_ESCAPES = {'"': '"', "\\": "\\", "n": "\n", "r": "\r", "t": "\t"}


def _value(token: str) -> str:
    if token.startswith('"'):
        return re.sub(r"\\(.)", lambda match: _ESCAPES.get(match[1], match[0]), token[1:-1])
    return token


def _statements(source: str) -> list[Statement]:
    root: list[Statement] = []
    stack: list[Statement] = []
    comment_start = None
    for line, raw in enumerate(source.split("\n"), start=1):
        content = raw.strip()
        if comment_start is not None:
            if content.endswith("*/"):
                comment_start = None
            continue
        if content.startswith("/*"):
            if not content.endswith("*/"):
                comment_start = line
            continue
        if not content or content.startswith(("//", "#")):
            continue

        tokens = []
        end = 0
        for token in _TOKEN.finditer(content):
            gap = content[end:token.start()]
            if '"' in gap:
                raise DslError(line, "Invalid token or unterminated quoted string.")
            if (tokens or gap) and not gap.isspace():
                raise DslError(line, "Invalid token or missing whitespace between tokens.")
            tokens.append(token[0])
            end = token.end()
        if end != len(content):
            raise DslError(line, "Invalid token or unterminated quoted string.")
        if tokens == ["}"]:
            if not stack:
                raise DslError(line, "Unexpected closing brace.")
            stack.pop().end_line = line
            continue
        body = [] if tokens[-1] == "{" else None
        if body is not None:
            tokens.pop()
        if not tokens or any(token in ("{", "}") for token in tokens):
            raise DslError(line, "Place an opening brace after a declaration and a closing brace on its own line.")

        statement = Statement(line, tokens, body, line)
        siblings = stack[-1].body if stack else root
        assert siblings is not None
        siblings.append(statement)
        if body is not None:
            if len(stack) >= 32:
                raise DslError(line, "Blocks can be nested up to 32 levels.")
            stack.append(statement)
    if comment_start is not None:
        raise DslError(comment_start, "Unclosed block comment.")
    if stack:
        raise DslError(stack[-1].line, "Missing closing brace for this block.")
    return root


@dataclass
class DslWorkspace:
    model: ArchitectureModel
    view_keys: set[str]
    main_system: ArchitectureElement | None = None
    deployment_system_id: str | None = None


@dataclass
class StructurizrDslParser:
    """One reader per document. DSL identifiers become the IDs of model elements."""

    elements: dict[str, ArchitectureElement] = field(default_factory=dict, init=False)
    relationships: dict[tuple[str, str, str], ArchitectureRelationship] = field(default_factory=dict, init=False)
    nodes: list[DeploymentNode] = field(default_factory=list, init=False)
    names: set[tuple[str, str | None, str]] = field(default_factory=set, init=False)
    placements: set[str] = field(default_factory=set, init=False)
    environment: str | None = field(default=None, init=False)
    workspace_block: Statement = field(init=False)
    model_block: Statement = field(init=False)
    views_block: Statement | None = field(default=None, init=False)
    environment_block: Statement | None = field(default=None, init=False)
    element_statements: dict[str, Statement] = field(default_factory=dict, init=False)
    relationship_statements: dict[tuple[str, str, str], Statement] = field(default_factory=dict, init=False)
    deployment_statements: dict[str, Statement] = field(default_factory=dict, init=False)
    view_statements: dict[str, Statement] = field(default_factory=dict, init=False)

    def parse(self, source: str) -> DslWorkspace:
        statements = _statements(source)
        if not statements or statements[0].keyword != "workspace":
            raise DslError(statements[0].line if statements else 1, "Expected a workspace declaration.")
        if len(statements) != 1:
            raise DslError(statements[1].line, "Expected one workspace.")
        workspace = statements[0]
        self.workspace_block = workspace
        workspace.check(1, 3, block=True)
        if workspace.tokens[1:2] == ["extends"]:
            raise DslError(workspace.line, "Workspace extensions are outside the editor's supported DSL.")
        name, description = self._values(workspace, 1, "Architecture", "")
        if not name.strip():
            raise DslError(workspace.line, "Workspace name cannot be blank.")
        sections = workspace.body or []
        if not sections or sections[0].keyword != "model":
            raise DslError(workspace.line, "Expected a model block inside the workspace.")
        model_block, *rest = sections
        self.model_block = model_block
        model_block.check(1, 1, block=True)
        for statement in model_block.body or []:
            if statement.tokens[1:2] == ["->"]:
                self._read_relationship(statement)
            elif statement.keyword == "deploymentenvironment" and statement.tokens[1:2] != ["="]:
                self._read_environment(statement)
            else:
                self._read_element(statement, None)

        model = ArchitectureModel(
            project_name=name,
            description=description,
            elements=list(self.elements.values()),
            relationships=list(self.relationships.values()),
            deployment_nodes=self.nodes,
            deployment_environment=self.environment,
        )
        if not rest:
            return DslWorkspace(model, set())
        views = rest[0]
        if views.keyword != "views" or len(rest) > 1:
            raise DslError(views.line if views.keyword != "views" else rest[1].line, "Expected a single views block after the model.")
        self.views_block = views
        return self._read_views(views, model)

    @staticmethod
    def _values(statement: Statement, start: int, *defaults: str) -> list[str]:
        tokens = statement.tokens[start:]
        if any(token in ("=", "->") for token in tokens):
            raise DslError(statement.line, "Quote literal values containing operators.")
        return [_value(token) for token in tokens] + list(defaults[len(tokens):])

    def _unique_name(self, statement: Statement, kind: str, parent_id: str | None, name: str) -> None:
        if not name.strip():
            raise DslError(statement.line, "Name cannot be blank.")
        key = (kind, parent_id, name.casefold())
        if key in self.names:
            raise DslError(statement.line, f"Duplicate name '{name}' in the same scope.")
        self.names.add(key)

    def _read_element(self, statement: Statement, parent: ArchitectureElement | None) -> None:
        types = {
            "person": ElementType.PERSON,
            "softwaresystem": ElementType.SOFTWARE_SYSTEM,
            "container": ElementType.CONTAINER,
            "component": ElementType.COMPONENT,
        }
        tokens = statement.tokens
        if len(tokens) < 3 or tokens[1] != "=" or tokens[2].lower() not in types:
            raise DslError(statement.line, "Expected an element declaration such as 'api = container \"API\"'.")
        identifier, _, kind = tokens[:3]
        if not _IDENTIFIER.fullmatch(identifier):
            raise DslError(statement.line, f"Invalid element identifier '{identifier}'.")
        if identifier in self.elements or identifier in self.deployment_statements:
            raise DslError(statement.line, f"Duplicate element identifier '{identifier}'.")
        kind = kind.lower()
        statement.check(4, 6 if kind in ("container", "component") else 5)
        name, description, technology = self._values(statement, 3, "", "", "")
        parent_id = parent.id if parent else None
        self._unique_name(statement, kind, parent_id, name)

        tags = set()
        children = []
        for child in statement.body or []:
            if child.keyword == "tags" and child.tokens[1:2] != ["="]:
                child.check(2, len(child.tokens), block=False)
                for value in self._values(child, 1):
                    tags.update(tag.strip().casefold() for tag in value.split(","))
            else:
                children.append(child)
        element_type = types[kind]
        if element_type == ElementType.SOFTWARE_SYSTEM and "external" in tags:
            element_type = ElementType.EXTERNAL_SYSTEM

        allowed_parents = {
            ElementType.CONTAINER: ElementType.SOFTWARE_SYSTEM,
            ElementType.COMPONENT: ElementType.CONTAINER,
        }
        if (parent.type if parent else None) != allowed_parents.get(element_type):
            location = allowed_parents[element_type].value if element_type in allowed_parents else "model"
            raise DslError(statement.line, f"'{identifier}' must be declared inside a {location} block.")
        element = ArchitectureElement(
            id=identifier, name=name, type=element_type, description=description,
            technology=technology or None, parent_id=parent_id,
        )
        self.elements[identifier] = element
        self.element_statements[identifier] = statement
        for child in children:
            self._read_element(child, element)

    def _reference(self, statement: Statement, identifier: str) -> ArchitectureElement:
        if identifier not in self.elements:
            raise DslError(statement.line, f"Unknown element '{identifier}'. Declare it before referencing it.")
        return self.elements[identifier]

    def _read_relationship(self, statement: Statement) -> None:
        statement.check(4, 5, block=False)
        source, _, destination = statement.tokens[:3]
        self._reference(statement, source)
        self._reference(statement, destination)
        description, technology = self._values(statement, 3, "", "")
        if not description.strip():
            raise DslError(statement.line, "Relationship description cannot be blank.")
        key = (source, destination, description)
        if key in self.relationships:
            raise DslError(statement.line, f"Duplicate relationship from '{source}' to '{destination}'.")
        self.relationships[key] = ArchitectureRelationship(
            source_id=source, destination_id=destination, description=description,
            technology=technology or None,
        )
        self.relationship_statements[key] = statement

    def _read_environment(self, statement: Statement) -> None:
        statement.check(2, 2, block=True)
        if self.environment is not None:
            raise DslError(statement.line, "The architecture model supports one deployment environment.")
        self.environment, = self._values(statement, 1, "")
        self.environment_block = statement
        if not self.environment.strip():
            raise DslError(statement.line, "Deployment environment name cannot be blank.")
        for child in statement.body or []:
            self._read_node(child, None)

    def _read_node(self, statement: Statement, parent_id: str | None) -> None:
        tokens = statement.tokens
        named = len(tokens) >= 3 and tokens[1] == "="
        offset = 2 if named else 0
        if len(tokens) <= offset or tokens[offset].lower() != "deploymentnode":
            raise DslError(statement.line, "Expected a deploymentNode declaration.")
        statement.check(2 + offset, 4 + offset)
        name, description, technology = self._values(statement, 1 + offset, "", "", "")
        self._unique_name(statement, "deploymentNode", parent_id, name)
        if named and not _IDENTIFIER.fullmatch(tokens[0]):
            raise DslError(statement.line, f"Invalid deployment identifier '{tokens[0]}'.")
        # Older DSL uses anonymous nodes. Their paths stay stable when siblings are inserted or removed.
        identifier = tokens[0] if named else f"deployment:{parent_id or ''}/{quote(name.casefold(), safe='')}"
        if identifier in self.elements or identifier in self.deployment_statements:
            raise DslError(statement.line, f"Duplicate element identifier '{identifier}'.")
        self.deployment_statements[identifier] = statement
        node = DeploymentNode(
            id=identifier, name=name, description=description,
            technology=technology or None, parent_id=parent_id,
        )
        self.nodes.append(node)
        for child in statement.body or []:
            if child.keyword != "containerinstance":
                self._read_node(child, node.id)
                continue
            child.check(2, 2, block=False)
            identifier = child.tokens[1]
            if self._reference(child, identifier).type != ElementType.CONTAINER:
                raise DslError(child.line, f"'{identifier}' must reference a container.")
            if identifier in self.placements:
                raise DslError(child.line, f"The architecture model supports one placement for '{identifier}'.")
            self.placements.add(identifier)
            node.container_ids.append(identifier)

    def _read_views(self, section: Statement, model: ArchitectureModel) -> DslWorkspace:
        section.check(1, 1, block=True)
        view_types = {"systemcontext": "context", "container": "container",
                      "component": "component", "deployment": "deployment"}
        keys = set()
        explicit_keys = set()
        component_systems = set()
        main_system = None
        deployment_system_id = None
        for view in section.body or []:
            kind = view_types.get(view.keyword)
            if kind is None:
                raise DslError(view.line, f"Unsupported view type '{view.tokens[0]}'.")
            args = 3 if kind == "deployment" else 2
            view.check(args, args + 2, block=True)
            scope = view.tokens[1]
            if kind != "deployment" or scope != "*":
                target = self._reference(view, scope)
                accepted = ElementType.CONTAINER if kind == "component" else ElementType.SOFTWARE_SYSTEM
                if target.type != accepted:
                    raise DslError(view.line, f"'{scope}' must reference a {accepted.value}.")
                if kind == "component":
                    component_systems.add(target.parent_id)
                else:
                    if main_system is not None and main_system.id != scope:
                        raise DslError(view.line, "Context, Container and scoped Deployment views must use the same system.")
                    main_system = target
            if kind == "deployment":
                if _value(view.tokens[2]) != self.environment:
                    raise DslError(view.line, "Deployment view must reference the declared environment.")
                deployment_system_id = None if scope == "*" else scope
            key = f"component:{scope}" if kind == "component" else kind
            if key in keys:
                raise DslError(view.line, f"Only one '{kind}' view is supported for this scope.")
            keys.add(key)
            self.view_statements[key] = view
            explicit_key, _ = self._values(view, args, "", "")
            if len(view.tokens) > args:
                if not _VIEW_KEY.fullmatch(explicit_key):
                    raise DslError(view.line, "View keys may contain only letters, numbers, underscores and hyphens.")
                if explicit_key in explicit_keys:
                    raise DslError(view.line, f"Duplicate view key '{explicit_key}'.")
                explicit_keys.add(explicit_key)
            self._read_view_body(view)
        if main_system is None and len(component_systems) == 1:
            main_system = self.elements.get(next(iter(component_systems)))
        return DslWorkspace(model, keys, main_system, deployment_system_id)

    @staticmethod
    def _read_view_body(view: Statement) -> None:
        directives = set()
        for child in view.body or []:
            if child.keyword in directives:
                raise DslError(child.line, f"Duplicate '{child.tokens[0]}' directive.")
            directives.add(child.keyword)
            if child.keyword == "include" and child.tokens[1:] == ["*"]:
                child.check(2, 2, block=False)
            elif child.keyword == "autolayout":
                child.check(1, 4, block=False)
                direction, *spacing = child.tokens[1:] or ["tb"]
                if direction.lower() not in ("lr", "rl", "tb", "bt") or any(
                    not re.fullmatch(r"[0-9]+", value) for value in spacing
                ):
                    raise DslError(child.line, "Invalid autoLayout direction or spacing.")
            else:
                raise DslError(child.line, "Supported view directives are 'include *' and 'autoLayout'.")
        if "include" not in directives:
            raise DslError(view.line, "Add 'include *' to use the app's C4 view projection.")
