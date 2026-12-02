"use client";

import { ArrowLeft, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { useFieldArray, useForm } from "react-hook-form";
import { EditorDialog } from "@/modules/admin/record-editor-dialog";
import { MediaPicker, type MediaOption } from "@/modules/media/picker";
import { parseGroupFields, type OptionGroup } from "./options";

type VariantFields = { name: string; min: number; max: number; choices: { name: string; amount: string; mediaId: string }[] };
const presets = ["Tamaño", "Presentación", "Masa", "Término", "Salsa", "Complementos", "Extras"];
const newChoice = { name: "", amount: "0", mediaId: "" };

function fieldsFor(group: OptionGroup): VariantFields {
  return { ...group, choices: group.choices.map(({ name, cents, mediaId }) => ({ name, amount: (cents / 100).toFixed(2), mediaId: mediaId ?? "" })) };
}

function VariantDialog({ initial, product, media, onMedia, onClose, onSave, onRemove }: {
  media: MediaOption[];
  onMedia: (assets: MediaOption[]) => void;
  initial?: OptionGroup;
  product: string;
  onClose: () => void;
  onSave: (fields: VariantFields) => void;
  onRemove?: () => void;
}) {
  const form = useForm<VariantFields>({ defaultValues: initial ? fieldsFor(initial) : { name: "", min: 1, max: 1, choices: [newChoice] } });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "choices" });
  const presetsId = useId();
  const [error, setError] = useState("");
  const title = initial ? "Editar variante" : "Nueva variante";
  return <EditorDialog onClose={onClose} header={(heading, close) => <div className="variant-dialog-heading">
    <button type="button" className="button" aria-label="Volver al platillo" onClick={close}><ArrowLeft size={20} aria-hidden="true" /></button>
    <div><h2 id={heading}>{title}</h2><p className="muted">{product}</p></div>
  </div>}>
    <form className="action-form" onSubmit={event => {
      event.stopPropagation();
      const dialog = event.currentTarget.closest("dialog");
      void form.handleSubmit(values => {
        try { onSave(values); dialog?.close(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : "Revisa las opciones de la variante."); }
      })(event);
    }}>
      <datalist id={presetsId}>{presets.map(preset => <option key={preset} value={preset} />)}</datalist>
      <div className="variant-fields">
        <label>Nombre del grupo<input required maxLength={120} list={presetsId} placeholder="Ej. Tamaño" {...form.register("name")} /></label>
        <label>Mínimo<input required type="number" min={0} max={20} {...form.register("min", { valueAsNumber: true })} /></label>
        <label>Máximo<input required type="number" min={1} max={20} {...form.register("max", { valueAsNumber: true })} /></label>
      </div>
      <p className="muted">Usa mínimo 0 para complementos opcionales.</p>
      <ul className="variant-choices">{fields.map((choice, row) => <li key={choice.id}>
        <label>Opción {row + 1}<input required maxLength={120} placeholder="Ej. Individual" {...form.register(`choices.${row}.name`)} /></label>
        <label>Adicional (MXN)<input required type="number" min={0} max={1_000_000} step="0.01" {...form.register(`choices.${row}.amount`)} /></label>
        <button className="button small" type="button" aria-label={`Quitar opción ${row + 1}`} disabled={fields.length === 1} onClick={() => remove(row)}><Trash2 size={16} aria-hidden="true" /></button>
        <div className="variant-photo-picker"><MediaPicker label={`Fotografía de la opción ${row + 1} (opcional)`} images initial={media}
          selected={choice.mediaId ? [choice.mediaId] : []} onChange={(ids, assets) => {
            form.setValue(`choices.${row}.mediaId`, ids[0] ?? "", { shouldDirty: true });
            onMedia(assets);
          }} /></div>
      </li>)}</ul>
      <div className="variant-actions">
        <button className="button small" type="button" disabled={fields.length === 30} onClick={() => append(newChoice, { shouldFocus: false })}>
          <Plus size={16} aria-hidden="true" /> Agregar opción
        </button>
        {onRemove && <button className="button small danger" type="button" onClick={event => {
          onRemove();
          event.currentTarget.closest("dialog")?.close();
        }}><Trash2 size={16} aria-hidden="true" /> Quitar variante</button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button className="button primary" type="submit">Guardar variante</button></div>
    </form>
  </EditorDialog>;
}

export function VariantEditor({ initial, media = [] }: { initial: OptionGroup[]; media?: MediaOption[] }) {
  const [knownMedia, setKnownMedia] = useState(media);
  const [groups, setGroups] = useState(initial);
  const [editing, setEditing] = useState<{ index: number; product: string } | null>(null);
  const formFields = groups.map(fieldsFor);
  const open = (button: HTMLButtonElement, index: number) => {
    const name = button.form?.elements.namedItem("name");
    const product = name instanceof HTMLInputElement ? name.value.trim() : "";
    setEditing({ index, product: product || "Nuevo platillo" });
  };

  return <section className="variant-editor">
    <h3><SlidersHorizontal size={18} aria-hidden="true" /> Variantes y complementos</h3>
    <input type="hidden" name="groupsJson" value={JSON.stringify(formFields)} />
    {groups.length > 0 && <ul className="variant-list">{groups.map((group, index) => <li key={group.name}>
      <span><strong>{group.name}</strong><small className="muted">{group.choices.map(choice => choice.name).join(", ")}</small></span>
      <button type="button" className="button small" aria-label={`Editar variante ${group.name}`} onClick={event => open(event.currentTarget, index)}>
        <Pencil size={16} aria-hidden="true" /> Editar
      </button>
    </li>)}</ul>}
    <button className="button" type="button" aria-haspopup="dialog" disabled={groups.length === 12} onClick={event => open(event.currentTarget, groups.length)}>
      <Plus size={18} aria-hidden="true" /> Agregar variante
    </button>
    {editing && createPortal(<VariantDialog initial={groups[editing.index]} product={editing.product} media={knownMedia}
      onMedia={assets => setKnownMedia(previous => [...new Map([...previous, ...assets].map(asset => [asset.id, asset])).values()])} onClose={() => setEditing(null)}
      onSave={values => {
        const next = [...formFields];
        next[editing.index] = values;
        setGroups(parseGroupFields(JSON.stringify(next)));
      }}
      onRemove={editing.index < groups.length ? () => {
        setGroups(groups.filter((_, index) => index !== editing.index));
      } : undefined}
    />, document.body)}
  </section>;
}
