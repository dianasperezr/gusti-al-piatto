"use client";

import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { MediaPicker, type MediaOption } from "@/modules/media/picker";
import { ProgrammingFields } from "@/modules/hours/programming-fields";
import { promotion } from "./rules";
import "./fields.css";

type Entry = { name: string; description: string; mediaId: string | null; gallery: { mediaId: string }[]; published: boolean; active: boolean; options: unknown };
type Target = { id: string; name: string };
const normalized = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function TargetPicker({ name, title, targets, initial }: { name: string; title: string; targets: Target[]; initial: string[] }) {
  const [selected, setSelected] = useState(initial);
  const [query, setQuery] = useState("");
  const id = useId();
  const visible = targets.filter(target => normalized(target.name).includes(normalized(query)));
  return <fieldset className="promotion-targets"><legend>{title}</legend>
    {selected.map(value => <input key={value} type="hidden" name={name} value={value} />)}
    <label htmlFor={id}>Buscar categoría o platillo<input id={id} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Escribe para filtrar…" /></label>
    <small>{selected.length ? `${selected.length} seleccionados` : "Ninguno seleccionado"}</small>
    {selected.filter(value => !targets.some(target => target.id === value)).map(value => <p key={value} className="muted">Registro no disponible <button type="button" className="button small" onClick={() => setSelected(values => values.filter(id => id !== value))}>Quitar de la selección</button></p>)}
    <div className="promotion-target-list">{visible.map(target => <label className="check" key={target.id}>
      <input type="checkbox" checked={selected.includes(target.id)} onChange={event => setSelected(values => event.target.checked ? [...values, target.id] : values.filter(value => value !== target.id))} />{target.name}
    </label>)}{!visible.length && <p className="muted">No hay coincidencias.</p>}</div>
  </fieldset>;
}

export function PromotionFields({ record, media, targets, timezone }: { record?: Entry | null; media: MediaOption[]; targets: Target[]; timezone: string }) {
  const options = promotion.parse(record?.options ?? { method: "percent", amount: 10 });
  const [type, setType] = useState<string>(options.method === "multibuy" ? `${options.minimum}x${options.amount}` : options.method);
  const [scope, setScope] = useState(record && !options.targets.length ? "all" : "selected");
  const [hideOutside, setHideOutside] = useState(options.hideOutside);
  const form = useForm({ defaultValues: { name: record?.name ?? "", description: record?.description ?? "", restrictions: options.restrictions,
    published: record ? record.published && record.active : false, banner: options.banner } });
  const multiple = type === "2x1" || type === "3x2";
  const legacy = type === "fixed" || type === "price";
  const gated = type === "availability" || hideOutside;
  return <>
    <label>Nombre de la promoción<input {...form.register("name")} required maxLength={120} placeholder="Ej. Miércoles 2×1 en pizzas clásicas" /></label>
    <label className="check"><input type="checkbox" {...form.register("published")} />Activar promoción durante su programación</label>
    <input type="hidden" name="manageStatus" value="1" /><input type="hidden" name="active" value="on" />
    <input type="hidden" name="method" value={multiple ? "multibuy" : type} />
    <input type="hidden" name="priority" value={options.priority} />
    <input type="hidden" name="stacking" value={options.stacking ? "on" : ""} />
    <input type="hidden" name="minimum" value={multiple ? type === "2x1" ? 2 : 3 : legacy || type === "percent" && options.method === "percent" ? options.minimum : 1} />
    <input type="hidden" name="promotionScope" value={scope} />
    <input type="hidden" name="hideOutside" value={gated ? "on" : ""} />
    <fieldset className="promotion-benefit"><legend>¿Qué vas a ofrecer?</legend>
      <label>Tipo de promoción<select value={type} onChange={event => setType(event.target.value)}>
        <option value="percent">Porcentaje de descuento</option><option value="2x1">2×1 · Lleva 2 y paga 1</option>
        <option value="3x2">3×2 · Lleva 3 y paga 2</option><option value="availability">Disponibilidad de platillos por días</option>
        <option value="notice">Aviso informativo, sin descuento</option>
        {options.method === "fixed" && <option value="fixed">Descuento fijo (promoción existente)</option>}
        {options.method === "price" && <option value="price">Precio por grupo (promoción existente)</option>}
      </select></label>
      {type === "percent" ? <label>Porcentaje de descuento<input key="percent" name="amount" type="number" required min="1" max="100" step="1" defaultValue={options.method === "percent" ? options.amount : 10} /><small>Ejemplo: 10 significa 10% menos sobre el precio base.</small></label>
        : legacy ? <label>{type === "fixed" ? "Descuento en centavos" : "Precio del grupo en centavos"}<input key={type} name="amount" type="number" required min="0" max="100000000" defaultValue={options.amount} /><small>Configuración existente: por cada {options.minimum} unidades del mismo platillo.</small></label>
          : <input type="hidden" name="amount" value={multiple ? type === "2x1" ? 1 : 2 : 0} />}
      {multiple && <p className="promotion-explanation">{type === "2x1" ? "Por cada 2 unidades del mismo platillo, se cobra 1." : "Por cada 3 unidades del mismo platillo, se cobran 2."} Las unidades que sobren se cobran a precio regular. Puedes elegir variantes distintas del mismo platillo; sus adicionales se cobran aparte.</p>}
      {type === "percent" && <p className="muted">{options.method === "percent" && options.minimum > 1 ? `A partir de ${options.minimum} unidades del mismo platillo. ` : "Se aplica a cada unidad de los platillos seleccionados. "}Los adicionales de variantes se cobran aparte.</p>}
      {type === "availability" && <p className="promotion-explanation">Ideal para la lasaña de viernes a domingo. Estos platillos solo se mostrarán cuando esta promoción esté activada y dentro de sus días y horarios. No cambia su precio.</p>}
    </fieldset>
    <fieldset><legend>¿Dónde aplica?</legend>
      <label>Selecciona el alcance<select value={scope} onChange={event => setScope(event.target.value)}>
        <option value="selected">Categorías o platillos específicos</option><option value="all">Todo el catálogo</option>
      </select></label>
      <p className="muted">Una categoría incluye sus subcategorías. Para miércoles, puedes elegir Pizzas y excluir Pizzas clásicas.</p>
      {scope === "selected" && <TargetPicker name="targets" title="Incluir" targets={targets} initial={options.targets} />}
      <details open={options.exclusions.length > 0 || undefined}><summary>Excluir categorías o platillos (opcional)</summary>
        <TargetPicker name="exclusions" title="No aplica en" targets={targets} initial={options.exclusions} />
      </details>
    </fieldset>
    <fieldset><legend>Visibilidad de los platillos</legend>
      <label className="check"><input type="checkbox" checked={gated} disabled={type === "availability"} onChange={event => setHideOutside(event.target.checked)} />Mostrar estos platillos solo mientras esta promoción esté vigente</label>
      <p className="muted">{gated ? "Se ocultarán del menú y no se podrán pedir fuera de la programación o si desactivas la promoción. Selecciona categorías o platillos específicos." : "Fuera de la promoción, los platillos seguirán visibles a su precio regular."}</p>
    </fieldset>
    <ProgrammingFields initial={options} timezone={timezone} />
    <label>Descripción para el cliente (opcional)<textarea {...form.register("description")} rows={3} maxLength={2000} /></label>
    <label>Condiciones adicionales (opcional)<textarea {...form.register("restrictions")} rows={2} maxLength={600} placeholder="Ej. Válido para consumir en restaurante" /></label>
    <MediaPicker label="Fotos y videos (opcional)" name="mediaSequence" multiple ordered cover initial={media}
      selected={[...new Set([record?.mediaId, ...record?.gallery.map(item => item.mediaId) ?? []].filter((id): id is string => !!id))]} />
    <label className="check"><input type="checkbox" {...form.register("banner")} />Destacar como banner en la sección de promociones</label>
  </>;
}
