from collections import OrderedDict, defaultdict
from concurrent.futures import Future
from dataclasses import dataclass
from hashlib import sha256
from json import dumps
from threading import Lock

from app.models.architecture import ArchitectureModel, ElementType
from app.models.views import ArchitectureView, ViewDescriptor, ViewEnvelope, ViewGroup, ViewPlan
from app.services.views import C4ViewExtractor


def _fingerprint(value: object) -> str:
    return sha256(dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


@dataclass(frozen=True)
class ViewSource:
    model: ArchitectureModel
    plan: ViewPlan

    def revision(self) -> str:
        return _fingerprint([self.model.model_dump(mode="json"), self.plan.model_dump(mode="json")])

    def catalogue(self) -> dict[str, ViewDescriptor]:
        """Fingerprint model dependencies without projecting nodes, edges or groups."""
        if not self.plan.keys:
            return {}
        elements = {element.id: element for element in self.model.elements}
        owners = {element.id: element.parent_id for element in self.model.elements if element.type == ElementType.COMPONENT}
        structure = _fingerprint([(element.id, element.type, element.parent_id) for element in self.model.elements])
        systems = _fingerprint([element.model_dump(mode="json") for element in self.model.elements
                                if element.parent_id is None])
        containers = _fingerprint([element.model_dump(mode="json") for element in self.model.elements
                                   if element.type == ElementType.CONTAINER])
        components: dict[str, list] = defaultdict(list)
        for identifier, owner in owners.items():
            if owner is not None:
                components[owner].append(elements[identifier].model_dump(mode="json"))
        relations_by_owner: dict[str, list] = defaultdict(list)
        relationships = []
        for relation in self.model.relationships:
            data = relation.model_dump(mode="json")
            relationships.append(data)
            for owner in {owners.get(relation.source_id), owners.get(relation.destination_id)} - {None}:
                relations_by_owner[owner].append(data)
        relations = _fingerprint(relationships)
        deployment = _fingerprint([node.model_dump(mode="json") for node in self.model.deployment_nodes])

        scope_id = self.plan.main_system_id
        for identifier in (scope_id, self.plan.deployment_system_id):
            if identifier is not None and (identifier not in elements or elements[identifier].type != ElementType.SOFTWARE_SYSTEM):
                raise ValueError(f"Unknown software system scope '{identifier}'.")
        catalogue = {}
        for key in self.plan.keys:
            title = None
            requested_scope = scope_id
            kind = key
            if key == "context":
                dependencies = [systems, relations]
            elif key == "container":
                dependencies = [systems, containers, relations]
            elif key == "deployment":
                title = "Deployment"
                requested_scope = self.plan.deployment_system_id if self.plan.declared else scope_id
                dependencies = [containers, relations, deployment, requested_scope, self.plan.declared]
            elif key.startswith("component:"):
                requested_scope = key.split(":", 1)[1]
                element = elements.get(requested_scope)
                if element is None or element.type != ElementType.CONTAINER:
                    raise ValueError(f"Unknown component view scope '{requested_scope}'.")
                kind = "component"
                title = f"Component: {element.name}"
                dependencies = [systems, containers, components.get(element.id, []), relations_by_owner.get(element.id, [])]
            else:
                raise ValueError(f"Unknown C4 view '{key}'.")
            catalogue[key] = ViewDescriptor(
                view_type=kind, title=title, scope_id=requested_scope,
                version=_fingerprint([1, key, scope_id, structure, *dependencies]),
            )
        return catalogue

    def render(self, extractor: C4ViewExtractor, key: str) -> ArchitectureView:
        model = self.model
        if key == "deployment" and self.plan.deployment_system_id is not None:
            allowed = {element.id for element in model.elements if element.parent_id == self.plan.deployment_system_id}
            nodes = [node.model_copy(update={"container_ids": [
                container for container in node.container_ids if container in allowed
            ]}) for node in model.deployment_nodes]
            model = model.model_copy(update={"deployment_nodes": nodes})
        view = extractor.project(model, key, self.plan.main_system_id)
        if key == "deployment" and self.plan.declared:
            view = view or ArchitectureView(view_type="deployment", title="Deployment", nodes=[], edges=[])
            return view.model_copy(update={"scope_id": self.plan.deployment_system_id, "groups": [
                ViewGroup(id=node.id, name=node.name, kind="deployment_node", technology=node.technology,
                          parent_id=node.parent_id)
                for node in model.deployment_nodes
            ]})
        if view is None and key.startswith("component:"):
            scope = key.split(":", 1)[1]
            container = next(element for element in model.elements if element.id == scope)
            return ArchitectureView(view_type="component", title=f"Component: {container.name}",
                                    scope_id=scope, nodes=[], edges=[])
        if view is None:
            raise ValueError(f"View '{key}' has no projection.")
        return view


class ViewRevisionExpired(LookupError):
    pass


class UnknownView(LookupError):
    pass


class ViewRevisionMismatch(ValueError):
    pass


class ViewProxy:
    """Keep immutable view sources and materialize each requested projection once."""

    def __init__(self, real_subject: C4ViewExtractor, revision_limit: int = 32, view_limit: int = 128):
        self.real_subject = real_subject
        self.revision_limit = revision_limit
        self.view_limit = view_limit
        self.sources: OrderedDict[str, tuple[ViewSource, dict[str, ViewDescriptor]]] = OrderedDict()
        self.views: OrderedDict[str, ArchitectureView] = OrderedDict()
        self.pending: dict[str, Future[ArchitectureView]] = {}
        self.lock = Lock()

    def register(self, source: ViewSource, expected_revision: str | None = None) -> tuple[str, dict[str, ViewDescriptor]]:
        revision = source.revision()
        if expected_revision is not None and revision != expected_revision:
            raise ViewRevisionMismatch("The workspace does not match the requested view revision.")
        with self.lock:
            if revision in self.sources:
                self.sources.move_to_end(revision)
                return revision, self.sources[revision][1]
        catalogue = source.catalogue()
        with self.lock:
            self.sources[revision] = source, catalogue
            self.sources.move_to_end(revision)
            if len(self.sources) > self.revision_limit:
                self.sources.popitem(last=False)
        return revision, catalogue

    def get(self, revision: str, key: str) -> ViewEnvelope:
        with self.lock:
            entry = self.sources.get(revision)
            if entry is None:
                raise ViewRevisionExpired("The view revision expired. Restore its model to request the view.")
            self.sources.move_to_end(revision)
        source, catalogue = entry
        if key not in catalogue:
            raise UnknownView(f"View '{key}' is unavailable in this architecture.")
        version = catalogue[key].version
        return ViewEnvelope(revision=revision, key=key, version=version,
                            view=self._resolve(source, key, version))

    def _resolve(self, source: ViewSource, key: str, version: str) -> ArchitectureView:
        with self.lock:
            cached = self.views.get(version)
            if cached is not None:
                self.views.move_to_end(version)
                return cached
            pending = self.pending.get(version)
            owner = pending is None
            if pending is None:
                pending = self.pending[version] = Future()
        if not owner:
            return pending.result()
        try:
            view = source.render(self.real_subject, key)
            with self.lock:
                self.views[version] = view
                if len(self.views) > self.view_limit:
                    self.views.popitem(last=False)
            pending.set_result(view)
            return view
        except Exception as exc:
            pending.set_exception(exc)
            raise
        finally:
            with self.lock:
                self.pending.pop(version)
