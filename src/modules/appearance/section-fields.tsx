"use client";

import type { VisualLayout, VisualSection } from "./layout-schema";

export function SectionAppearanceFields({ section, style, onChange }: {
  section: VisualSection; style: VisualLayout["style"]; onChange: (value: VisualSection["appearance"]) => void;
}) {
  const appearance = section.appearance;
  return <details className="section-style-fields"><summary>Estilo de esta sección</summary>
    <p className="muted">Cada ajuste puede usar la configuración del sitio o un valor propio. El diseño original se conserva mientras no lo cambies.</p>
    <div className="field-grid">{(["background", "primary", "secondary"] as const).map(key => <fieldset key={key}>
      <legend>{({ background: "Fondo", primary: "Color principal y botones", secondary: "Detalles y acentos" })[key]}</legend>
      <label className="check"><input type="checkbox" checked={!appearance[key]} onChange={event => onChange({ ...appearance, [key]: event.target.checked ? "" : style[key] })} />Usar configuración del sitio</label>
      {appearance[key] && <label>Color<input type="color" value={appearance[key]} onChange={event => onChange({ ...appearance, [key]: event.target.value })} /></label>}
    </fieldset>)}</div>
    <div className="field-grid">{(["titleFont", "bodyFont", "detailFont", "buttonFont"] as const).map(key => <label key={key}>
      {({ titleFont: "Tipografía de títulos", bodyFont: "Tipografía de descripciones y texto", detailFont: "Tipografía de detalles", buttonFont: "Tipografía de botones y enlaces" })[key]}
      <select value={appearance[key]} onChange={event => onChange({ ...appearance, [key]: event.target.value })}>
        <option value="inherit">Usar configuración del sitio</option><option value="classic">Clásica</option><option value="modern">Moderna</option><option value="editorial">Editorial</option>
      </select>
    </label>)}</div>
    <button className="button small" type="button" onClick={() => onChange({ background: "", primary: "", secondary: "", titleFont: "inherit", bodyFont: "inherit", detailFont: "inherit", buttonFont: "inherit" })}>Restablecer estilo del sitio</button>
  </details>;
}

export function ContactLinkFields({ section, onChange, onInherit }: {
  section: VisualSection; onChange: (links: VisualSection["contactLinks"]) => void; onInherit: (value: boolean) => void;
}) {
  return <fieldset><legend>Redes sociales, correo y teléfonos</legend>
    <label className="check"><input type="checkbox" checked={section.useGlobalContact} onChange={event => onInherit(event.target.checked)} />Incluir teléfonos y redes del sitio</label>
    <p className="muted">Agrega botones con un texto y su enlace: https:// para redes sociales, mailto:hola@restaurante.com para correo o tel:+525555555555 para llamar.</p>
    {section.contactLinks.map((link, index) => <div className="section-contact-link" key={index}>
      <label>Texto o número de teléfono<input maxLength={140} value={link.label} onChange={event => onChange(section.contactLinks.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} /></label>
      <label>Enlace<input value={link.url} maxLength={1000} placeholder="https://, mailto: o tel:" onChange={event => onChange(section.contactLinks.map((item, i) => i === index ? { ...item, url: event.target.value } : item))} /></label>
      <button className="button small" type="button" aria-label={"Quitar contacto " + (index + 1)} onClick={() => onChange(section.contactLinks.filter((_, i) => i !== index))}>Quitar</button>
    </div>)}
    <button className="button small" type="button" disabled={section.contactLinks.length >= 16} onClick={() => onChange([...section.contactLinks, { label: "", url: "" }])}>Agregar red social, correo o teléfono</button>
    <p className="muted">La dirección y los horarios se mantienen vinculados a la configuración del restaurante.</p>
  </fieldset>;
}
