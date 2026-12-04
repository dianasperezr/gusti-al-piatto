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

test("el banner usa nombre, descripción y beneficio sin duplicar explicaciones", () => {
  const promo = { id: "promo", name: "Promoción interna", method: "multibuy", minimum: 2, amount: 1, media: null,
    description: "Descripción de la promoción", restrictions: "", scopeLabel: "Aplica en: Pastas clásicas", bannerTitle: "Noche de pasta",
    bannerEyebrow: "", bannerBenefit: "", bannerConditions: "Ven a compartir" };
  const html = renderMenu({ ...menu, promotions: [promo] });
  assert.match(html, /Promoción interna/);
  assert.match(html, /Descripción de la promoción/);
  assert.match(html, /Lleva 2 y paga 1/);
  assert.match(html, /Aplica en: Pastas clásicas/);
  assert.doesNotMatch(html, /Para disfrutar más|Por cada 2 unidades|Noche de pasta|Ven a compartir/);
  const empty = renderMenu({ ...menu, promotions: [{ ...promo, description: "", bannerTitle: "", bannerConditions: "" }] });
  assert.doesNotMatch(empty, /Noche de pasta|Ven a compartir|Por cada 2 unidades/);
  assert.doesNotMatch(empty, /Descripción de la promoción/);
});

test("la cabecera respeta logo, nombre, enlaces seleccionados y secciones ocultas o eliminadas", () => {
  const info = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "info"), assets: [] };
  const hidden = { ...info, id: "58c4e858-06d8-4674-9979-69b4eca168bb", hidden: true };
  const style = { headerStyle: "photo", navigation: "none", showRestaurantName: false, headerLinks: [
    { sectionId: hidden.id, label: "Oculto" }, { sectionId: info.id, label: "Nuestra cocina" }, { sectionId: "eliminada", label: "Eliminada" }] };
  const value = { ...menu, logo: "/media/logo", visual: { style, sections: [info, hidden] } };
  const header = renderMenu(value).match(/<header[^>]*>[\s\S]*?<\/header>/)[0];
  assert.match(header, /class="header-logo"/);
  assert.match(header, /Nuestra cocina/);
  assert.doesNotMatch(header, /Oculto|Eliminada|header-restaurant-name/);
  assert.match(renderMenu({ ...value, visual: { ...value.visual, style: { ...style, showRestaurantName: true } } }), /class="header-restaurant-name">Prueba/);
  assert.doesNotMatch(renderMenu({ ...value, visual: { ...value.visual, style: { ...style, headerLinks: [] } } }), /aria-label="Navegación principal"/);
});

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
  const story = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "info"), title: "Nuestra cocina",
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
  assert.equal((html.match(/class="restaurant-story /g) ?? []).length, 1);
  const removed = renderMenu({ ...menu, visual: { style, sections: [contactSection] } });
  assert.doesNotMatch(removed, /restaurant-story/);
});

test("la galería no muestra acciones, contacto enlaza teléfonos y correo y el pie es una línea segura", () => {
  const make = (n, type) => ({ ...emptySection(`58c4e858-06d8-4674-9979-${String(n).padStart(12, "0")}`, type), assets: [] });
  const gallery = { ...make(1, "gallery"), button: "Botón eliminado", url: "https://example.com/galeria" };
  const contactSection = { ...make(2, "contact"), useGlobalContact: false, contactLinks: [
    { label: "Correo", url: "mailto:hola@example.com" }, { label: "55 1234 5678", url: "tel:+525512345678" }] };
  const footer = { ...make(3, "footer"), footerText: "Gusti · [Privacidad](/privacidad) · <script>alert(1)</script>" };
  const html = renderMenu({ ...menu, contact: { ...contact, instagram: "https://example.com/instagram" },
    visual: { style: { headerStyle: "photo", navigation: "none" }, sections: [gallery, contactSection, footer] } });
  assert.doesNotMatch(html, /Botón eliminado|example.com\/instagram/);
  assert.match(html, /section-grid component-gallery/);
  assert.match(html, /href="mailto:hola@example.com"/);
  assert.match(html, /href="tel:\+525512345678"/);
  assert.match(html, /footer-line">Gusti · <a href="\/privacidad">Privacidad<\/a>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});

test("los estilos y botones de una sección no alteran las otras ni habilitan platillos no disponibles", () => {
  const info = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "info"), assets: [], showButton: false, button: "No mostrar",
    appearance: { background: "#123456", primary: "", secondary: "", titleFont: "modern", bodyFont: "inherit", detailFont: "inherit", buttonFont: "inherit" } };
  const catalog = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168bb", "catalog"), assets: [] };
  const html = renderMenu({ ...menu, items: [{ ...product, available: false }], visual: {
    style: { headerStyle: "photo", navigation: "none" }, sections: [info, catalog] } });
  assert.doesNotMatch(html, /No mostrar|aria-label="Elegir variantes de/);
  assert.equal((html.match(/--section-background:#123456/g) ?? []).length, 1);
  assert.equal((html.match(/--section-title-font:Arial/g) ?? []).length, 1);
  assert.match(html, /Pizza de prueba/);
});

test("una sección de subcategoría conserva solo sus platillos y respeta su disponibilidad", () => {
  const section = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "catalog"), categoryId: "clasicas", assets: [] };
  const value = { ...menu, categories: [{ id: "pizzas", name: "Pizzas", description: "", media: null }], items: [
    { ...product, name: "Pizza clásica", categoryId: "pizzas", subcategoryId: "clasicas", available: false },
    { ...product, id: "otra", name: "Pizza especial", categoryId: "pizzas", subcategoryId: "especiales" },
  ], visual: { style: { headerStyle: "photo", navigation: "horizontal", categoryNavigation: true }, sections: [section] } };
  const html = renderMenu(value);
  assert.match(html, /Pizza clásica/);
  assert.match(html, /No disponible/);
  assert.doesNotMatch(html, /Pizza especial|Elegir variantes de Pizza clásica/);
  const daily = renderMenu({ ...value, visual: { ...value.visual, sections: [{ ...section, type: "daily" }] } });
  assert.doesNotMatch(daily, /Pizza clásica|Pizza especial/);
});

test("las variantes de información conservan fotografía y enlace de respaldo salvo solo texto", () => {
  const info = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168ba", "info"), assets: [] };
  const catalog = { ...emptySection("58c4e858-06d8-4674-9979-69b4eca168bb", "catalog"), assets: [] };
  for (const variant of ["default", "split", "reverse", "banner", "text"]) {
    const html = renderMenu({ ...menu, visual: { style: { headerStyle: "photo", navigation: "none" }, sections: [{ ...info, variant }, catalog] } });
    assert.match(html, new RegExp(`href="#${catalog.id}"[^>]*>Explorar el menú`));
    if (variant === "text") assert.doesNotMatch(html, /pasta\.webp/);
    else assert.match(html, /pasta\.webp/);
  }
});
