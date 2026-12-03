"use client";

import { useId, useState } from "react";
import "./catalog-target-picker.css";

export type TargetKind = "CATEGORY" | "PRODUCT" | "COMBO" | "PROMOTION";

export type CatalogTarget = {
  id: string;
  name: string;
  kind?: TargetKind;
  context?: string;
};

const segments: readonly { kind: TargetKind; label: string }[] = [
  { kind: "CATEGORY", label: "Categorías" },
  { kind: "PRODUCT", label: "Platillos" },
  { kind: "COMBO", label: "Paquetes" },
  { kind: "PROMOTION", label: "Promociones" },
];

const kindLabels: Record<TargetKind, string> = {
  CATEGORY: "Categoría",
  PRODUCT: "Platillo",
  COMBO: "Paquete",
  PROMOTION: "Promoción",
};

const normalized = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function CatalogTargetPicker({
  name,
  title,
  targets,
  initial,
  selected: controlled,
  onChange,
}: {
  name: string;
  title: string;
  targets: CatalogTarget[];
  initial: string[];
  selected?: string[];
  onChange?: (next: string[]) => void;
}) {
  const [internal, setInternal] = useState(initial);
  const selected = controlled ?? internal;
  const update = (next: string[]) => {
    if (controlled === undefined) setInternal(next);
    onChange?.(next);
  };

  const available = segments.filter(segment => targets.some(target => (target.kind ?? "PRODUCT") === segment.kind));
  const [tab, setTab] = useState<TargetKind | "SELECTED">(() =>
    available.find(segment => targets.some(target => (target.kind ?? "PRODUCT") === segment.kind && initial.includes(target.id)))?.kind
    ?? available[0]?.kind ?? "CATEGORY");
  const [query, setQuery] = useState("");
  const searchId = useId();
  const activeTab = tab === "SELECTED" || available.some(segment => segment.kind === tab) ? tab : (available[0]?.kind ?? "SELECTED");
  const term = normalized(query.trim());

  const segmentTargets = targets.filter(target =>
    activeTab === "SELECTED" ? selected.includes(target.id) : (target.kind ?? "PRODUCT") === activeTab);
  const visible = segmentTargets.filter(target =>
    !term || normalized([target.name, target.context].filter(Boolean).join(" ")).includes(term));
  const activeLabel = activeTab === "SELECTED"
    ? "seleccionados"
    : (segments.find(segment => segment.kind === activeTab)?.label.toLowerCase() ?? "catálogo");
  const unavailable = selected.filter(value => !targets.some(target => target.id === value));

  function toggle(id: string, checked: boolean) {
    update(checked ? (selected.includes(id) ? selected : [...selected, id]) : selected.filter(value => value !== id));
  }

  return <div className="catalog-target-picker">
    <p className="catalog-target-title">{title}</p>
    {selected.map(value => <input key={value} type="hidden" name={name} value={value} />)}
    <div className="target-segments" role="tablist" aria-label={"Segmentos para " + title}>
      {available.map(segment => {
        const count = targets.filter(target => (target.kind ?? "PRODUCT") === segment.kind && selected.includes(target.id)).length;
        return <button key={segment.kind} type="button" role="tab" className="button small"
          aria-selected={activeTab === segment.kind} onClick={() => setTab(segment.kind)}>
          {segment.label}{count > 0 && <span className="target-segment-count">{count}</span>}
        </button>;
      })}
      <button type="button" role="tab" className="button small"
        aria-selected={activeTab === "SELECTED"} onClick={() => setTab("SELECTED")}>
        Seleccionados<span className="target-segment-count">{selected.length}</span>
      </button>
    </div>
    <label htmlFor={searchId}>Buscar en {activeLabel}
      <input id={searchId} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Escribe para filtrar…" />
    </label>
    {unavailable.map(value => <p key={value} className="muted target-unavailable">
      Registro no disponible <button type="button" className="button small" onClick={() => toggle(value, false)}>Quitar de la selección</button>
    </p>)}
    <div className="catalog-target-list" role="tabpanel">
      {visible.map(target => {
        const kind = target.kind ?? "PRODUCT";
        const detail = activeTab === "SELECTED"
          ? [kindLabels[kind], target.context].filter(Boolean).join(" · ")
          : target.context;
        return <label className="check catalog-target-item" key={target.id}>
          <input type="checkbox" checked={selected.includes(target.id)} onChange={event => toggle(target.id, event.target.checked)} />
          <span className="catalog-target-copy">
            <strong>{target.name}</strong>
            {detail && <small>{detail}</small>}
          </span>
        </label>;
      })}
      {!visible.length && <p className="muted">
        {term ? "No hay coincidencias en este segmento." : activeTab === "SELECTED" ? "No has seleccionado elementos todavía." : "No hay elementos en este segmento."}
      </p>}
    </div>
  </div>;
}
