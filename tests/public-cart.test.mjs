import "./helpers/render-components.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
const [{ MenuView }, { ItemOptions }, { parseOptions }] = await Promise.all([
  import("../src/modules/catalog/menu-view.tsx"), import("../src/modules/catalog/item-options.tsx"), import("../src/modules/admin/config.ts"),
]);

const groups = [{ name: "Tamaño", min: 1, max: 1, choices: [{ name: "Grande", cents: 0 }, { name: "Megagrande", cents: 4500 }] },
  { name: "Tipo", min: 1, max: 1, choices: [{ name: "Uno", cents: 0 }, { name: "Dos", cents: 0 }] }];
const product = { id: "58c4e858-06d8-4674-9979-69b4eca168ba", name: "Pizza de prueba", kind: "PRODUCT", description: "", media: null,
  gallery: [], categoryId: null, subcategory: null, priceCents: 12000, available: true, featured: false, last: false, components: [], groups, offers: [] };
const money = parseOptions("CURRENCY", {});
const contact = parseOptions("CONTACT", { whatsapp: "", ordering: false, cartEnabled: true, address: "", phone: "", instagram: "", facebook: "", timezone: "America/Mexico_City" });
const menu = { visual: null, name: "Prueba", headline: "", cover: null, logo: "", appearance: { eyebrow: "", accent: "#a94f2b", background: "#f8f3e8", logoId: "" },
  contact, money, base: money.base, rate: money.rate, orderOpen: true, open: true, closed: false, refresh: false,
  categories: [], items: [product, { ...product, id: "58c4e858-06d8-4674-9979-69b4eca168bb", name: "Agua", groups: [] }], promotions: [], hours: [], sections: [] };
const renderMenu = value => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} }, createElement(MenuView, { menu: value })));

test("el menú permite elegir variantes y agregar al carrito con WhatsApp desactivado o sin configurar", () => {
  const html = renderMenu(menu);
  assert.match(html, /aria-label="Elegir variantes de Pizza de prueba"/);
  assert.match(html, /aria-label="Agregar Agua al carrito"/);
  assert.match(html, /aria-label="Carrito, 0 artículos"/);
  assert.match(html, /El envío de pedidos por WhatsApp está desactivado/);
});

test("el horario de envío no oculta los controles del carrito pero la desactivación del carrito sí", () => {
  const closed = renderMenu({ ...menu, orderOpen: false, contact: { ...contact, ordering: true, whatsapp: "525555555555" } });
  assert.match(closed, /aria-label="Elegir variantes de Pizza de prueba"/);
  assert.match(closed, /aria-label="Agregar Agua al carrito"/);
  const disabled = renderMenu({ ...menu, contact: { ...contact, cartEnabled: false } });
  assert.doesNotMatch(disabled, /aria-label="(?:Elegir variantes de|Agregar Agua al carrito)/);
  const unavailable = renderMenu({ ...menu, items: [{ ...product, available: false }] });
  assert.doesNotMatch(unavailable, /aria-label="Elegir variantes de/);
});

test("el selector público muestra cada variante obligatoria, sus adicionales y la selección guardada", () => {
  const props = { item: product, currency: "MXN", base: "MXN", rate: money.rate, money, onAdd() {}, initial: [{ group: "Tamaño", choices: ["Megagrande"] }] };
  const html = renderToStaticMarkup(createElement(ItemOptions, props));
  assert.match(html, /Elige tus variantes/);
  assert.match(html, /Tamaño · Obligatorio/);
  assert.match(html, /Tipo · Obligatorio/);
  assert.match(html, /name="Tamaño"[^>]*checked=""[^>]*value="Megagrande"/);
  assert.match(html, /45\.00/);
  assert.match(html, /type="submit">Agregar al carrito/);
  const disabled = renderToStaticMarkup(createElement(ItemOptions, { ...props, disabled: true }));
  assert.match(disabled, /Megagrande/);
  assert.match(disabled, /type="submit" disabled="">Agregar al carrito/);
});
