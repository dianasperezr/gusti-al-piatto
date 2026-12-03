import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptySection, visualSettings } from "../src/modules/appearance/layout-schema.ts";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "./layout-actions": "export async function saveVisualForm() { return {}; }",
    "@/modules/media/picker": "export function MediaPicker() { return null; }",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const { LayoutEditor } = await import("../src/modules/appearance/layout-editor.tsx");
const style = visualSettings.parse({ name: "Gusti", description: "", logoId: "", coverId: "", primary: "#a94f2b", secondary: "#56603b", background: "#f8f3e8",
  typography: "classic", icon: "utensils", headerStyle: "photo", fixedHeader: true, navigation: "horizontal", fixedNavigation: false,
  compactMobile: true, categoryNavigation: true, cartVisible: true, orderButton: "Pedir" });
function render(type) {
  return renderToStaticMarkup(createElement(LayoutEditor, { assets: [], categories: [], published: true,
    initial: { version: 3, style, sections: [emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", type)] } })).split('<details class="panel visual-global">')[0];
}

test("el editor ofrece tipos unificados y las propiedades que corresponden a cada sección", () => {
  const gallery = render("gallery");
  assert.doesNotMatch(gallery, /<legend>Presentación|Texto del botón|Destino del botón|<option value="(?:story|banner)"/);
  assert.match(gallery, /siempre en cuadrícula/);
  assert.match(gallery, /Portada \/ banner/);
  const contact = render("contact");
  assert.match(contact, /Agregar red social, correo o teléfono/);
  assert.match(contact, /Mostrar dirección y enlace al mapa/);
  assert.doesNotMatch(contact, /Texto del botón|Destino del botón/);
  const footer = render("footer");
  assert.match(footer, /Línea del pie de página/);
  assert.doesNotMatch(footer, /<label>Título|Texto del botón|Destino del botón|Mostrar detalles decorativos/);
  for (const type of ["hero", "info"]) {
    const html = render(type);
    assert.match(html, /Variante de diseño/);
    assert.match(html, /Mostrar botón de sección/);
    assert.match(html, /Tipografía de títulos/);
    assert.match(html, /Restablecer estilo del sitio/);
  }
});
