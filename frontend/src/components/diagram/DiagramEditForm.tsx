import { useState } from "react";

import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { ArchitectureModel, DiagramEdit, ElementType } from "../../types/architecture";

export type EditForm = Extract<DiagramEdit, { kind: "save_element" | "save_deployment" | "save_relationship" }>;

const PARENT_TYPES: Partial<Record<ElementType, ElementType>> = {
  container: "software_system",
  component: "container",
};

interface DiagramEditFormProps {
  initial: EditForm;
  model: ArchitectureModel;
  deploymentScope?: string | null;
  busy: boolean;
  onSave: (edit: EditForm) => void;
  onCancel: () => void;
}

export function DiagramEditForm({ initial, model, deploymentScope, busy, onSave, onCancel }: DiagramEditFormProps) {
  const [edit, setEdit] = useState(initial);
  const [confirmTechnology, setConfirmTechnology] = useState(false);
  const elements = model.elements;
  const deploymentNodes = model.deployment_nodes ?? [];
  const names = new Map(elements.map((element) => [element.id, element.name]));
  const elementOptions = elements.map((element) => (
    <option value={element.id} key={element.id}>
      {element.name}{element.parent_id ? ` · ${names.get(element.parent_id)}` : ""}
    </option>
  ));
  const title = edit.kind === "save_element" ? (edit.id ? "Edit element" : "Add element")
    : edit.kind === "save_deployment" ? (edit.id ? "Edit deployment node" : "Add deployment node")
      : (edit.previous ? "Edit relationship" : "Add relationship");
  const parentOptions = (type: ElementType, id: string | null) => elements.filter((element) => {
    if (element.type !== PARENT_TYPES[type]) return false;
    let ancestor: string | null = element.id;
    while (ancestor) {
      if (ancestor === id) return false;
      ancestor = elements.find((candidate) => candidate.id === ancestor)?.parent_id ?? null;
    }
    return true;
  });
  const elementEdit = edit.kind === "save_element" && initial.kind === "save_element" ? edit : undefined;
  const previous = elementEdit?.id ? elements.find((element) => element.id === elementEdit.id) : undefined;
  const typeChanged = !!previous && previous.type !== elementEdit?.type;
  const parentChanged = !!previous && previous.parent_id !== elementEdit?.parent_id;
  const removesTechnology = typeChanged && !!previous?.technology && !!elementEdit && !PARENT_TYPES[elementEdit.type];
  const hasChildren = typeChanged && elements.some((element) => element.parent_id === elementEdit?.id);
  const hasPlacement = (typeChanged || parentChanged) && deploymentNodes.some((node) =>
    !!elementEdit?.id && node.container_ids.includes(elementEdit.id)) &&
    (elementEdit?.type !== "container" || !!deploymentScope && elementEdit.parent_id !== deploymentScope);
  const issue = hasChildren ? "Move the child elements first. The new type cannot contain them."
    : hasPlacement ? "Remove the deployment placement first. It would be invalid after this edit." : undefined;

  return (
    <form className="diagram-edit" aria-label={title} onSubmit={(event) => {
      event.preventDefault();
      if (issue || (removesTechnology && !confirmTechnology)) return;
      onSave(edit.kind === "save_element" && !PARENT_TYPES[edit.type]
        ? { ...edit, technology: null, confirm_technology_removal: removesTechnology && confirmTechnology }
        : edit);
    }}>
      <h3 className="inspector__title">{title}</h3>
      <fieldset className="diagram-edit__fields" disabled={busy}>
        {edit.kind === "save_element" && (
          <>
            <label>
              Element type
              <select value={edit.type} onChange={(event) => {
                const type = event.target.value as ElementType;
                const parents = parentOptions(type, edit.id);
                const parent = parents.find((element) => element.id === edit.parent_id) ?? (parents.length === 1 ? parents[0] : undefined);
                setConfirmTechnology(false);
                setEdit({ ...edit, type, parent_id: parent?.id ?? null });
              }}>
                {Object.entries(ELEMENT_TYPE_LABELS).map(([type, label]) => (
                    <option value={type} key={type}>{type === "external_system" ? "External Software System" : label}</option>
                ))}
              </select>
            </label>
            {PARENT_TYPES[edit.type] && (
              <label>
                Parent
                <select required value={edit.parent_id ?? ""} onChange={(event) => setEdit({ ...edit, parent_id: event.target.value || null })}>
                  <option value="">Select a parent</option>
                  {parentOptions(edit.type, edit.id).map((element) => (
                    <option value={element.id} key={element.id}>{element.name}{element.parent_id ? ` · ${names.get(element.parent_id)}` : ""}</option>
                  ))}
                </select>
              </label>
            )}
            {!PARENT_TYPES[edit.type] && <p className="field-hint">Parent · None (top level){edit.type === "external_system" && " · outside the system boundary"}</p>}
            {(typeChanged || parentChanged) && !issue && <p className="field-hint">
              This moves the declaration and updates affected views. Existing relationships and source links are kept.
            </p>}
            {issue && <p className="field-error" role="alert">{issue}</p>}
            {removesTechnology && <label>
              <span><input type="checkbox" checked={confirmTechnology} onChange={(event) => setConfirmTechnology(event.target.checked)} />
                Remove technology “{previous.technology}”. The selected type has no technology field.</span>
            </label>}
          </>
        )}
        {edit.kind === "save_deployment" && edit.id === null && (
          <label>
            Parent deployment node
            <select value={edit.parent_id ?? ""} onChange={(event) => setEdit({ ...edit, parent_id: event.target.value || null })}>
              <option value="">Top level</option>
              {deploymentNodes.map((node) => <option value={node.id} key={node.id}>{node.name}</option>)}
            </select>
          </label>
        )}
        {edit.kind === "save_relationship" ? (
          <>
            <label>
              From
              <select required value={edit.relationship.source_id} onChange={(event) => setEdit({
                ...edit, relationship: { ...edit.relationship, source_id: event.target.value },
              })}>
                <option value="">Select a source</option>
                {elementOptions}
              </select>
            </label>
            <label>
              To
              <select required value={edit.relationship.destination_id} onChange={(event) => setEdit({
                ...edit, relationship: { ...edit.relationship, destination_id: event.target.value },
              })}>
                <option value="">Select a destination</option>
                {elementOptions}
              </select>
            </label>
            <label>
              Description
              <textarea required rows={2} value={edit.relationship.description} onChange={(event) => setEdit({
                ...edit, relationship: { ...edit.relationship, description: event.target.value },
              })} />
            </label>
            <label>
              Technology / protocol
              <input value={edit.relationship.technology ?? ""} onChange={(event) => setEdit({
                ...edit, relationship: { ...edit.relationship, technology: event.target.value || null },
              })} />
            </label>
          </>
        ) : (
          <>
            <label>
              Name
              <input required value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />
            </label>
            <label>
              Description
              <textarea rows={2} value={edit.description} onChange={(event) => setEdit({ ...edit, description: event.target.value })} />
            </label>
            {(edit.kind === "save_deployment" || edit.type === "container" || edit.type === "component") && (
              <label>
                Technology
                <input value={edit.technology ?? ""} onChange={(event) => setEdit({ ...edit, technology: event.target.value || null })} />
              </label>
            )}
          </>
        )}
        {edit.kind === "save_deployment" && (
          <fieldset className="diagram-edit__placements">
            <legend>Containers on this node</legend>
            <p className="field-hint">Selecting a container moves its placement here.</p>
            {elements.filter((element) => element.type === "container" &&
              (!deploymentScope || element.parent_id === deploymentScope)).map((element) => (
              <label key={element.id}>
                <input type="checkbox" checked={edit.container_ids.includes(element.id)} onChange={(event) => setEdit({
                  ...edit, container_ids: event.target.checked ? [...edit.container_ids, element.id]
                    : edit.container_ids.filter((id) => id !== element.id),
                })} />
                {element.name}
              </label>
            ))}
          </fieldset>
        )}
        <div className="button-row button-row--compact">
          <button type="submit" className="button button--primary" disabled={!!issue || (removesTechnology && !confirmTechnology)}>Apply edit</button>
          <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
