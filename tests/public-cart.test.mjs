import "./helpers/render-components.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { emptySection } from "../src/modules/appearance/layout-schema.ts";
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

test("el menú permite elegir variantes y agregar a mi pedido con WhatsApp desactivado o sin configurar", () => {
  const html = renderMenu(menu);
  assert.match(html, /aria-label="Elegir variantes de Pizza de prueba"/);
  assert.match(html, /aria-label="Agregar Agua a mi pedido"/);
  assert.match(html, /aria-label="Pedido, 0 artículos"/);
  assert.match(html, /Tu pedido/);
  assert.match(html, /Tu pedido está vacío\./);
  assert.match(html, /Vaciar pedido/);
  assert.match(html, /El envío de pedidos por WhatsApp está desactivado/);
});

test("la tarjeta permite abrir la promoción disponible sin exigir unidades en el pedido", () => {
  const html = renderMenu({ ...menu, items: [{ ...product, offers: [{ id: "promo", name: "Pizzas", method: "multibuy", minimum: 3, amount: 2, priority: 0, stacking: false, targets: [] }] }] });
  assert.match(html, /aria-label="Ver promoción disponible de Pizza de prueba"/);
  assert.match(html, />Promoción disponible<\/button>/);
  assert.doesNotMatch(renderMenu(menu), /Ver promoción disponible de/);
});

test("el diseño inicial muestra los platillos en un carrusel manual sin tener que publicar un diseño", () => {
  const html = renderMenu(menu);
  assert.match(html, /class="product-rail"/);
  assert.match(html, /class="product-rail-track"/);
  assert.match(html, /Platillos siguientes de Platillos/);
  assert.doesNotMatch(html, /avance automático/);
  assert.match(html, /Elegir variantes de Pizza de prueba/);
  assert.match(html, /Agregar Agua a mi pedido/);
});

test("el carrusel publicado separa categorías y permite volver a cuadrícula", () => {
  const categories = [{ id: "pizzas", name: "Pizzas", description: "", media: null }, { id: "bebidas", name: "Bebidas", description: "", media: null }];
  const items = [{ ...product, categoryId: "pizzas" }, { ...product, id: "pizza2", name: "Otra pizza", categoryId: "pizzas" },
    { ...product, id: "agua", name: "Agua", categoryId: "bebidas", groups: [] }];
  const section = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "catalog"), assets: [], layout: "carousel", autoplay: true };
  const style = { headerStyle: "photo", navigation: "none", categoryNavigation: false };
  const html = renderMenu({ ...menu, categories, items, visual: { style, sections: [section] } });
  assert.equal((html.match(/class="product-rail"/g) ?? []).length, 2);
  assert.match(html, /aria-roledescription="carrusel" aria-label="Pizzas"/);
  assert.match(html, /aria-roledescription="carrusel" aria-label="Bebidas"/);
  assert.match(html, /avance automático de Pizzas/);
  const grid = renderMenu({ ...menu, categories, items, visual: { style, sections: [{ ...section, layout: "grid" }] } });
  assert.doesNotMatch(grid, /class="product-rail"/);
  assert.match(grid, /class="menu-grid"/);
});

test("el horario de envío no oculta los controles del pedido pero la desactivación del pedido sí", () => {
  const closed = renderMenu({ ...menu, orderOpen: false, contact: { ...contact, ordering: true, whatsapp: "525555555555" } });
  assert.match(closed, /aria-label="Elegir variantes de Pizza de prueba"/);
  assert.match(closed, /aria-label="Agregar Agua a mi pedido"/);
  const disabled = renderMenu({ ...menu, contact: { ...contact, cartEnabled: false } });
  assert.doesNotMatch(disabled, /aria-label="(?:Elegir variantes de|Agregar Agua a mi pedido)/);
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
  assert.match(html, /type="submit">Agregar a mi pedido/);
  const disabled = renderToStaticMarkup(createElement(ItemOptions, { ...props, disabled: true }));
  assert.match(disabled, /Megagrande/);
  assert.match(disabled, /type="submit" disabled="">Agregar a mi pedido/);
});

test("el selector muestra la foto de cada opción sin cambiar su selección ni adicional", () => {
  const mediaId = "58c4e858-06d8-4674-9979-69b4eca168ba";
  const item = { ...product, groups: [{ ...groups[0], choices: [{ name: "Grande", cents: 4500, mediaId }] }] };
  const html = renderToStaticMarkup(createElement(ItemOptions, { item, currency: "MXN", base: "MXN", rate: money.rate, money,
    initial: [{ group: "Tamaño", choices: ["Grande"] }], onAdd() {} }));
  assert.match(html, new RegExp('src="/media/' + mediaId + '"'));
  assert.match(html, /alt="Grande"/);
  assert.match(html, /name="Tamaño"[^>]*checked=""[^>]*value="Grande"/);
  assert.match(html, /45\.00/);
});

test("la presentación pública usa los textos y foto editables sin insertar un bloque oculto antes de contacto", () => {
  const story = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "story"), title: "Nuestra cocina",
    description: "Texto editado en diseño", eyebrow: "Hecho en casa", button: "Conócenos", url: "https://example.com/cocina",
    assets: [{ src: "/media/foto-prueba", video: false }] };
  const contactSection = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168bb", "contact"), assets: [] };
  const style = { headerStyle: "photo", navigation: "none", categoryNavigation: false };
  const html = renderMenu({ ...menu, visual: { style, sections: [story, contactSection] } });
  assert.match(html, /Nuestra cocina/);
  assert.match(html, /Texto editado en diseño/);
  assert.match(html, /Hecho en casa/);
  assert.match(html, /href="https:\/\/example.com\/cocina"/);
  assert.match(html, /src="\/media\/foto-prueba"/);
  assert.equal((html.match(/class="restaurant-story"/g) ?? []).length, 1);
  const removed = renderMenu({ ...menu, visual: { style, sections: [contactSection] } });
  assert.doesNotMatch(removed, /restaurant-story/);
});
