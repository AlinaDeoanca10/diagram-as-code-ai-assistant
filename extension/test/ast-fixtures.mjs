export const structuralCases = [
  ["Flow.java", "package demo; import lib.Work; @Service public class Flow extends Parent implements Work { @Inject Flow(Work worker) {} public void run(){ worker.go(); } }",
    ["namespace:demo", "import:lib.Work", "class:Flow", "constructor:Flow", "method:run", "extends:Parent", "implements:Work", "injection:Work", "annotation:Service", "annotation:Inject", "call:worker.go"]],
  ["flow.py", "from .core import Work as Job\n@service\nclass Flow(Base):\n def __init__(self, dep: Job):\n  self.dep = dep\n def run(self):\n  self.dep.go()\n",
    ["import:.core.Work", "class:Flow", "constructor:__init__", "method:run", "extends:Base", "constructor-parameter:Job", "annotation:service", "call:self.dep.go"]],
  ["flow.js", "import {run as start} from './work'; export function boot(){ start(); }",
    ["import:./work", "function:boot", "export:boot", "call:start"]],
  ["flow.ts", "import type { Port } from './types'; export interface Work extends Base {} @Service() class Flow implements Work { constructor(@Inject(TOKEN) dep: Work){} }",
    ["import:./types", "interface:Work", "export:Work", "extends:Base", "class:Flow", "implements:Work", "constructor:constructor", "injection:Work", "annotation:Service", "annotation:Inject", "call:Service", "call:Inject"]],
  ["Flow.cs", "using Core.Work; namespace Demo; [ApiController] class Flow : Parent, Work { [Inject] private Work dep; public Flow(Work work) {} public void Run() { dep.Go(); } }",
    ["import:Core.Work", "namespace:Demo", "class:Flow", "constructor:Flow", "method:Run", "base:Parent", "base:Work", "injection:Work", "constructor-parameter:Work", "annotation:ApiController", "annotation:Inject", "call:dep.Go"]],
  ["flow.cpp", '#include "worker.hpp"\nnamespace core { class Flow : public Parent { public: Flow(Work* dep) {} void run(){ dep->go(); } }; }',
    ["import:worker.hpp", "namespace:core", "class:Flow", "constructor:Flow", "method:run", "base:Parent", "constructor-parameter:Work", "call:dep->go"]],
  ["flow.go", 'package flow\nimport api "core/api"\ntype Port interface { Run() }\ntype Flow struct{}\nfunc (f *Flow) Run() { api.Go() }',
    ["namespace:flow", "import:core/api", "interface:Port", "class:Flow", "method:Run", "call:api.Go"]],
  ["flow.rs", "use crate::work::{Worker, execute as run}; mod api; pub struct Flow{} impl Worker for Flow { fn go(&self){ run(); self.route(); }}",
    ["import:crate::work::Worker", "import:crate::work::execute", "module:api", "class:Flow", "export:Flow", "implements:Worker", "method:go", "call:run", "call:self.route"]],
  ["Flow.kt", "package demo\nimport core.Work\n@Service\nclass Flow @Inject constructor(private val dep: Work) : Parent(), Port {\n fun run(){dep.go()}\n}\n",
    ["namespace:demo", "import:core.Work", "class:Flow", "annotation:Service", "annotation:Inject", "constructor:Flow", "injection:Work", "base:Parent", "base:Port", "method:run", "call:dep.go"]],
];

export function structuralKeys(result, implicitModule, importName) {
  const { declarations, imports, exports, calls, types, annotations } = result.evidence;
  return new Set([
    ...declarations.filter(({ kind, name }) => kind !== "module" || name !== implicitModule).map(({ kind, name }) => `${kind}:${name}`),
    ...imports.map((binding) => `import:${importName({ ...binding, typeOnly: false }, result.grammar)}`),
    ...exports.map(({ name }) => `export:${name}`),
    ...calls.filter(({ target }) => target).map(({ target }) => `call:${target}`),
    ...types.filter(({ kind }) => kind !== "reference").map(({ kind, target }) => `${kind}:${target}`),
    ...annotations.map(({ name }) => `annotation:${name}`),
  ]);
}
