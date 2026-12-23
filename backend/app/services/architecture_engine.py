from app.models.api import ArchitectureSnapshot
from app.models.architecture import ArchitectureElement, ArchitectureModel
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
        )

    def from_dsl(self, source: str) -> ArchitectureSnapshot:
        workspace = StructurizrDslParser().parse(source)
        model = workspace.model
        self.validator.validate_or_raise(model)
        views = {}
        if workspace.view_keys:
            extractor = self.views
            if workspace.main_system is not None:
                extractor = _ScopedViewExtractor(workspace.main_system, self.validator)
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
        return ArchitectureSnapshot(
            model=model,
            views={key: view for key, view in views.items() if key in workspace.view_keys},
            dsl=source,
        )
