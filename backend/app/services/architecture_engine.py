from app.models.api import ArchitectureSnapshot
from app.models.architecture import ArchitectureModel, ElementType
from app.models.diagram_edit import DiagramEdit
from app.models.views import ViewPlan
from app.services.dsl_edit import DslEditor
from app.services.dsl_parser import StructurizrDslParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.validation import ArchitectureModelValidator
from app.services.view_proxy import ViewProxy, ViewSource
from app.services.views import C4ViewExtractor


class ArchitectureEngine:
    """Build consistent architecture snapshots independently of the input client or parser."""

    def __init__(self):
        self.validator = ArchitectureModelValidator()
        self.views = C4ViewExtractor(self.validator)
        self.dsl = StructurizrDSLGenerator(self.validator)
        self.view_proxy = ViewProxy(self.views)

    def from_model(self, model: ArchitectureModel, *, lazy: bool = False) -> ArchitectureSnapshot:
        dsl = self.dsl.generate(model)
        scope = self.views.select_main_system(model)
        scope_id = scope.id if scope else None
        plan = ViewPlan(keys=self.views.view_keys(model, scope_id), main_system_id=scope_id)
        return self._snapshot(ViewSource(model, plan), dsl, lazy, self.dsl.identifiers(model))

    def edit_dsl(self, source: str, edit: DiagramEdit, *, lazy: bool = False) -> ArchitectureSnapshot:
        return self.from_dsl(DslEditor(source).apply(edit), lazy=lazy)

    def from_dsl(self, source: str, *, lazy: bool = False) -> ArchitectureSnapshot:
        workspace = StructurizrDslParser().parse(source)
        model = workspace.model
        self.validator.validate_or_raise(model)
        scope = workspace.main_system or next(
            (element for element in model.elements if element.type == ElementType.SOFTWARE_SYSTEM), None,
        )
        order = ["context", "container", *(f"component:{element.id}" for element in model.elements
                                           if element.type == ElementType.CONTAINER), "deployment"]
        plan = ViewPlan(
            keys=[key for key in order if key in workspace.view_keys],
            main_system_id=scope.id if scope else None, deployment_system_id=workspace.deployment_system_id,
            declared=True,
        )
        return self._snapshot(ViewSource(model, plan), source, lazy)

    def _snapshot(
        self, source: ViewSource, dsl: str, lazy: bool, identifiers: dict[str, str] | None = None,
    ) -> ArchitectureSnapshot:
        if lazy:
            revision, catalogue = self.view_proxy.register(source)
            return ArchitectureSnapshot(
                model=source.model, dsl=dsl, dsl_identifiers=identifiers or {}, views={},
                view_revision=revision, view_plan=source.plan, view_catalog=catalogue,
            )
        return ArchitectureSnapshot(
            model=source.model, dsl=dsl, dsl_identifiers=identifiers or {},
            views={key: source.render(self.views, key) for key in source.plan.keys},
        )
