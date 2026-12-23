from app.models.api import ArchitectureSnapshot
from app.models.architecture import ArchitectureElement, ArchitectureModel, ElementType
from app.models.diagram_edit import DiagramEdit
from app.models.views import ArchitectureView, ViewGroup
from app.services.dsl_edit import DslEditor
from app.services.dsl_parser import StructurizrDslParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.validation import ArchitectureModelValidator
from app.services.views import C4ViewExtractor


class _ScopedViewExtractor(C4ViewExtractor):
    """Use the DSL's explicit system scope for the existing C4 projections."""

    def __init__(self, scope: ArchitectureElement, validator: ArchitectureModelValidator):
        super().__init__(validator)
        self.scope = scope

    def select_main_system(self, model: ArchitectureModel) -> ArchitectureElement:
        return self.scope


class ArchitectureEngine:
    """Build consistent architecture snapshots independently of the input client or parser."""

    def __init__(self):
        self.validator = ArchitectureModelValidator()
        self.views = C4ViewExtractor(self.validator)
        self.dsl = StructurizrDSLGenerator(self.validator)

    def from_model(self, model: ArchitectureModel) -> ArchitectureSnapshot:
        return ArchitectureSnapshot(
            model=model, views=self.views.extract(model), dsl=self.dsl.generate(model),
            dsl_identifiers=self.dsl.identifiers(model),
        )

    def edit_dsl(self, source: str, edit: DiagramEdit) -> ArchitectureSnapshot:
        return self.from_dsl(DslEditor(source).apply(edit))

    def from_dsl(self, source: str) -> ArchitectureSnapshot:
        workspace = StructurizrDslParser().parse(source)
        model = workspace.model
        self.validator.validate_or_raise(model)
        views = {}
        if workspace.view_keys:
            extractor = self.views
            scope = workspace.main_system or next(
                (element for element in model.elements if element.type == ElementType.SOFTWARE_SYSTEM), None,
            )
            if scope is not None:
                extractor = _ScopedViewExtractor(scope, self.validator)
            view_model = model
            if workspace.deployment_system_id is not None:
                in_scope = {
                    element.id for element in model.elements
                    if element.parent_id == workspace.deployment_system_id
                }
                nodes = [
                    node.model_copy(update={"container_ids": [
                        container_id for container_id in node.container_ids if container_id in in_scope
                    ]})
                    for node in model.deployment_nodes
                ]
                view_model = model.model_copy(update={"deployment_nodes": nodes})
            views = extractor.extract(view_model)
        for element in model.elements:
            key = f"component:{element.id}"
            if key in workspace.view_keys and key not in views:
                views[key] = ArchitectureView(
                    view_type="component", title=f"Component: {element.name}", scope_id=element.id,
                    nodes=[], edges=[],
                )
        if "deployment" in workspace.view_keys:
            deployment = views.get("deployment") or ArchitectureView(
                view_type="deployment", title="Deployment", nodes=[], edges=[],
            )
            views["deployment"] = deployment.model_copy(update={"scope_id": workspace.deployment_system_id, "groups": [
                ViewGroup(id=node.id, name=node.name, kind="deployment_node", technology=node.technology,
                          parent_id=node.parent_id)
                for node in model.deployment_nodes
            ]})
        return ArchitectureSnapshot(
            model=model,
            views={key: view for key, view in views.items() if key in workspace.view_keys},
            dsl=source,
        )
