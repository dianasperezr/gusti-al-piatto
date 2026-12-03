import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { emptySection, readVisualLayout, sectionTitle, visualLayout, visualSection } from "../src/modules/appearance/layout-schema.ts";
import { monetarySettings } from "../src/modules/currencies/settings.ts";

test("las secciones destacadas heredadas conservan contenido y presentación como catálogo", () => {
  const section = { ...emptySection(randomUUID(), "catalog"), type: "featured", title: "Selección de la casa", description: "Nuestra selección",
    media: [randomUUID()], categoryId: randomUUID(), layout: "list", limit: 5 };
  assert.deepEqual(visualSection.parse(section), { ...section, type: "catalog" });
});

test("el borrador permite componentes predefinidos y rechaza URLs con código", () => {
  const section = emptySection(randomUUID(), "banner");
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
  assert.deepEqual(upgraded.sections.map(section => section.type), ["catalog", "story", "contact"]);
  assert.equal(upgraded.version, 2);
  assert.equal(visualLayout.safeParse(upgraded).success, true);
  assert.equal(readVisualLayout({ style, sections: [...sections, contact] }).sections[1].id, upgraded.sections[1].id);
  assert.equal(readVisualLayout(upgraded).sections.length, 3);
  const removed = { ...upgraded, sections: upgraded.sections.filter(section => section.type !== "story") };
  assert.equal(readVisualLayout(removed).sections.some(section => section.type === "story"), false);
  const hidden = readVisualLayout({ style, sections: [{ ...contact, hidden: true }] });
  assert.equal(hidden.sections[0].hidden, true);
});
