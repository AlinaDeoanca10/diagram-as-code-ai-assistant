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

  return (
    <form className="diagram-edit" aria-label={title} onSubmit={(event) => {
      event.preventDefault();
      onSave(edit);
    }}>
      <h3 className="inspector__title">{title}</h3>
      <fieldset className="diagram-edit__fields" disabled={busy}>
        {edit.kind === "save_element" && edit.id === null && (
          <>
            <label>
              Type
              <select value={edit.type} onChange={(event) => {
                const type = event.target.value as ElementType;
                const parent = elements.find((element) => element.type === PARENT_TYPES[type]);
                setEdit({ ...edit, type, parent_id: parent?.id ?? null, technology: null });
              }}>
                {Object.entries(ELEMENT_TYPE_LABELS).map(([type, label]) => (
                  <option value={type} key={type}>{label}</option>
                ))}
              </select>
            </label>
            {PARENT_TYPES[edit.type] && (
              <label>
                Parent
                <select required value={edit.parent_id ?? ""} onChange={(event) => setEdit({ ...edit, parent_id: event.target.value || null })}>
                  <option value="">Select a parent</option>
                  {elements.filter((element) => element.type === PARENT_TYPES[edit.type]).map((element) => (
                    <option value={element.id} key={element.id}>{element.name}</option>
                  ))}
                </select>
              </label>
            )}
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
          <button type="submit" className="button button--primary">Apply edit</button>
          <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
