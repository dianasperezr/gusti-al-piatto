import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { emptySection, inlineSectionLinks, readVisualLayout, sectionTitle, visualLayout, visualSection } from "../src/modules/appearance/layout-schema.ts";
import { monetarySettings } from "../src/modules/currencies/settings.ts";

test("las secciones destacadas heredadas conservan contenido y presentación como catálogo", () => {
  const section = { ...emptySection(randomUUID(), "catalog"), type: "featured", title: "Selección de la casa", description: "Nuestra selección",
    media: [randomUUID()], categoryId: randomUUID(), layout: "list", limit: 5 };
  assert.deepEqual(visualSection.parse(section), { ...section, type: "catalog" });
});

test("el borrador permite componentes predefinidos y rechaza URLs con código", () => {
  const section = emptySection(randomUUID(), "hero");
  const style = {
    name: "Gusti", description: "", logoId: "", coverId: "", primary: "#a84027", secondary: "#303d2c", background: "#f8f4e9",
    typography: "classic", icon: "utensils", headerStyle: "photo", fixedHeader: true, navigation: "horizontal",
    fixedNavigation: false, compactMobile: true, categoryNavigation: true, cartStyle: "panel", cartVisible: true, orderButton: "Hacer pedido",
  };
  assert.equal(visualLayout.safeParse({ style, sections: [section] }).success, true);
  assert.equal(visualLayout.safeParse({ style, sections: [{ ...section, url: "javascript:alert(1)" }] }).success, false);
  assert.equal(visualLayout.safeParse({ style, sections: [section, section] }).success, false);
});

test("la moneda base permanece habilitada incluso cuando se desactivan las alternativas", () => {
  assert.deepEqual(monetarySettings.parse({ base: "USD", enabled: [] }).enabled, ["USD"]);
});

test("portadas e información conservan los bloques anteriores sin duplicarlos", () => {
  const source = { ...emptySection(randomUUID(), "info"), type: "story", title: "Texto conservado", media: [randomUUID()] };
  const restored = visualSection.parse(source);
  assert.equal(restored.type, "info");
  assert.equal(restored.variant, "split");
  assert.equal(restored.defaultImage, "pasta");
  assert.equal(restored.id, source.id);
  assert.deepEqual(restored.media, source.media);
  assert.equal(restored.title, source.title);
  const banner = visualSection.parse({ ...source, type: "banner" });
  assert.equal(banner.type, "hero");
  assert.equal(banner.variant, "banner");
  assert.equal(banner.showDetails, false);
  assert.deepEqual(visualSection.parse(banner), banner);
});

test("las galerías anteriores se normalizan a cuadrícula y retiran el botón", () => {
  for (const layout of ["grid", "list", "wide", "carousel"]) {
    const gallery = visualSection.parse({ ...emptySection(randomUUID(), "gallery"), layout, button: "Antes", url: "https://example.com" });
    assert.equal(gallery.layout, "grid");
    assert.equal(gallery.button, "");
    assert.equal(gallery.url, "");
    assert.equal(gallery.showButton, false);
  }
});

test("contacto y pie admiten enlaces seguros y rechazan protocolos ejecutables", () => {
  const contact = emptySection(randomUUID(), "contact");
  for (const url of ["https://example.com", "mailto:hola@example.com", "tel:+525555555555", "/menu", "#contacto"]) {
    assert.equal(visualSection.safeParse({ ...contact, contactLinks: [{ label: "Contacto", url }] }).success, true);
    assert.equal(visualSection.safeParse({ ...emptySection(randomUUID(), "footer"), footerText: `Escríbenos [aquí](${url})` }).success, true);
  }
  for (const url of ["javascript:alert(1)", "data:text/html,hola", "//example.com", "/\\example.com", "mailto:incorrecto"]) {
    const input = { ...contact, contactLinks: [{ label: "Contacto", url: url.trim() }] };
    assert.equal(visualSection.safeParse(input).success, false, url);
    assert.equal(visualSection.safeParse({ ...emptySection(randomUUID(), "footer"), footerText: `[Aquí](${url})` }).success, false, url);
  }
  const migrated = visualSection.parse({ ...contact, button: "Mapa propio", url: "https://example.com/mapa" });
  assert.deepEqual(migrated.contactLinks, [{ label: "Mapa propio", url: "https://example.com/mapa" }]);
  assert.deepEqual(visualSection.parse(migrated), migrated);
  assert.deepEqual(inlineSectionLinks("Hola [correo](mailto:hola@example.com)."), [{ text: "Hola " }, { text: "correo", url: "mailto:hola@example.com" }, { text: "." }]);
});

test("los estilos son opcionales, locales y validados al guardar", () => {
  const section = emptySection(randomUUID(), "info");
  assert.equal(section.appearance.background, "");
  assert.equal(section.appearance.titleFont, "inherit");
  const changed = visualSection.parse({ ...section, appearance: { background: "#010203", titleFont: "modern" } });
  assert.equal(changed.appearance.titleFont, "modern");
  assert.equal(changed.appearance.bodyFont, "inherit");
  assert.equal(visualSection.safeParse({ ...section, appearance: { background: "url(evil)" } }).success, false);
  assert.equal(visualSection.safeParse({ ...section, appearance: { titleFont: "unknown" } }).success, false);
});

test("el catálogo nuevo usa carrusel manual y los diseños guardados conservan su presentación", () => {
  const section = emptySection(randomUUID(), "catalog");
  assert.equal(section.layout, "carousel");
  assert.equal(section.autoplay, false);
  const { autoplay, autoplaySeconds, ...old } = { ...section, layout: "list" };
  void autoplay; void autoplaySeconds;
  const restored = visualSection.parse(old);
  assert.equal(restored.layout, "list");
  assert.equal(restored.autoplay, false);
  assert.equal(restored.autoplaySeconds, 5);
  assert.equal(visualSection.parse({ ...section, autoplay: true, autoplaySeconds: 8 }).autoplay, true);
  assert.equal(visualSection.safeParse({ ...section, autoplaySeconds: 0 }).success, false);
  assert.equal(visualSection.safeParse({ ...section, type: "hero" }).success, false);
});

test("la carta conserva la presentación heredada y aplica directamente los títulos y colores nuevos", () => {
  const style = {
    name: "Gusti", description: "", logoId: "", coverId: "", primary: "#a84027", secondary: "#303d2c", background: "#f8f4e9",
    typography: "classic", icon: "utensils", headerStyle: "photo", fixedHeader: true, navigation: "horizontal",
    fixedNavigation: false, compactMobile: true, categoryNavigation: true, cartVisible: true, orderButton: "Hacer pedido",
  };
  const sections = [{ ...emptySection(randomUUID(), "catalog"), title: "A la carta", layout: "wide" }];
  const legacy = readVisualLayout({ style: { ...style, cartStyle: "center" }, sections });
  assert.equal(legacy.style.primary, "#a94f2b");
  assert.equal(sectionTitle(legacy.sections[0], style.name), "Nuestro menú");
  assert.equal(legacy.sections[0].layout, "wide");
  const updated = readVisualLayout({ style, sections });
  assert.equal(updated.style.primary, style.primary);
  assert.equal(sectionTitle(updated.sections[0], style.name), "A la carta");
  const contact = emptySection(randomUUID(), "contact");
  const upgraded = readVisualLayout({ style, sections: [...sections, contact] });
  assert.deepEqual(upgraded.sections.map(section => section.type), ["catalog", "info", "contact"]);
  assert.equal(upgraded.version, 3);
  assert.equal(visualLayout.safeParse(upgraded).success, true);
  assert.equal(readVisualLayout({ style, sections: [...sections, contact] }).sections[1].id, upgraded.sections[1].id);
  assert.equal(readVisualLayout(upgraded).sections.length, 3);
  const removed = { ...upgraded, sections: upgraded.sections.filter(section => section.type !== "info") };
  assert.equal(readVisualLayout(removed).sections.some(section => section.type === "info"), false);
  const hidden = readVisualLayout({ style, sections: [{ ...contact, hidden: true }] });
  assert.equal(hidden.sections[0].hidden, true);
});
