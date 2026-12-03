import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { quoteCart } from "../src/modules/catalog/pricing.ts";
registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "@/lib/db": "export function db() { return globalThis.promotionMenuDb; }",
    "@/modules/appearance/layout-store": "export async function getVisual() { return null; }",
    "next/cache": "export const unstable_cache = fn => fn; export function revalidatePath() {} export function updateTag() {}",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const { getMenu } = await import("../src/modules/catalog/menu.ts");
const { ItemPromotions } = await import("../src/modules/promotions/item-promotions.tsx");
const uuid = n => `58c4e858-06d8-4674-9979-${String(n).padStart(12, "0")}`;
function entry(n, kind, data = {}) {
  return { id: uuid(n), kind, name: `Registro ${n}`, published: true, active: true, archivedAt: null, position: n,
    categoryId: null, subcategoryId: null, featured: false, priceCents: 10000, slug: null, description: "", media: null, comboItems: [], gallery: [], options: kind === "PRODUCT" ? { available: true } : {}, ...data };
}
function setup() {
  const records = [entry(1, "CATEGORY", { name: "Pizzas" }), entry(2, "CATEGORY", { name: "Clásicas", categoryId: uuid(1) }),
    entry(3, "CATEGORY", { name: "Limonadas" }), entry(4, "CATEGORY", { name: "Pastas" }), entry(5, "CATEGORY", { name: "Pastas clásicas", categoryId: uuid(4) }),
    entry(6, "CATEGORY", { name: "Pastas italianas", categoryId: uuid(4) }),
    entry(10, "PRODUCT", { name: "Pizza clásica", categoryId: uuid(1), subcategoryId: uuid(2) }),
    entry(11, "PRODUCT", { name: "Pizza especial", categoryId: uuid(1) }), entry(12, "PRODUCT", { name: "Limonada", categoryId: uuid(3) }),
    entry(13, "PRODUCT", { name: "Pasta clásica", categoryId: uuid(4), subcategoryId: uuid(5) }),
    entry(14, "PRODUCT", { name: "Pasta italiana", categoryId: uuid(4), subcategoryId: uuid(6) }), entry(15, "PRODUCT", { name: "Lasaña" }),
    entry(21, "PROMOTION", { name: "Lunes", options: { method: "percent", amount: 10, targets: [uuid(2)], days: [1] } }),
    entry(22, "PROMOTION", { name: "Martes", options: { method: "multibuy", minimum: 2, amount: 1, targets: [uuid(3)], days: [2] } }),
    entry(23, "PROMOTION", { name: "Miércoles clásicas", options: { method: "multibuy", minimum: 2, amount: 1, targets: [uuid(2)], days: [3] } }),
    entry(24, "PROMOTION", { name: "Miércoles especiales", options: { method: "multibuy", minimum: 3, amount: 2, targets: [uuid(1)], exclusions: [uuid(2)], days: [3] } }),
    entry(25, "PROMOTION", { name: "Jueves clásicas", options: { method: "multibuy", minimum: 2, amount: 1, targets: [uuid(5)], days: [4] } }),
    entry(26, "PROMOTION", { name: "Jueves italianas", options: { method: "percent", amount: 15, targets: [uuid(6)], days: [4] } }),
    entry(27, "PROMOTION", { name: "Lasaña fin de semana", options: { method: "availability", hideOutside: true, targets: [uuid(15)], days: [5, 6, 0] } }),
  ];
  globalThis.promotionMenuDb = { content: { findMany: async ({ where }) => {
    assert.ok(where.OR.some(clause => clause.kind === "PROMOTION" && clause.options?.path[0] === "hideOutside"), "Consulta los controles aunque estén desactivados");
    return records.filter(record => !record.archivedAt && (record.published && record.active || record.kind === "PROMOTION" && record.options.hideOutside));
  } } };
  return records;
}
const menuAt = day => getMenu(new Date(`2026-12-${day}T18:00:00Z`), false, true);
const dish = (menu, n) => menu.items.find(item => item.id === uuid(n));
const total = (menu, n, quantity) => quoteCart([{ item: dish(menu, n), quantity, selections: [] }], "MXN", 18, "MXN")[0]?.total;

test("el menú aplica la agenda semanal y excluye clásicas del 3×2 general", async () => {
  setup();
  const monday = await menuAt("07");
  assert.equal(total(monday, 10, 1), 9000);
  assert.equal(total(monday, 11, 1), 10000);
  const tuesday = await menuAt("08");
  assert.equal(total(tuesday, 12, 2), 10000);
  const wednesday = await menuAt("02");
  assert.equal(total(wednesday, 10, 2), 10000);
  assert.equal(total(wednesday, 11, 3), 20000);
  assert.deepEqual(dish(wednesday, 10).offers.map(offer => offer.name), ["Miércoles clásicas"]);
  assert.match(dish(wednesday, 11).offers[0].scopeLabel, /Excepto: Clásicas/);
  const thursday = await menuAt("03");
  assert.equal(total(thursday, 13, 2), 10000);
  assert.equal(total(thursday, 14, 1), 8500);
  assert.equal(total(thursday, 10, 1), 10000, "Una promoción normal vencida no oculta el platillo");
});

test("la lasaña solo aparece en sus días y se oculta también al desactivar su promoción", async () => {
  const records = setup();
  assert.equal(dish(await menuAt("02"), 15), undefined);
  assert.ok(dish(await menuAt("04"), 15));
  assert.ok(dish(await menuAt("05"), 15));
  assert.ok(dish(await menuAt("06"), 15));
  const control = records.find(record => record.id === uuid(27));
  control.active = false;
  assert.equal(dish(await menuAt("04"), 15), undefined);
  control.active = true; control.published = false;
  assert.equal(dish(await menuAt("04"), 15), undefined);
  control.published = true; control.options.hideOutside = false; control.options.method = "notice";
  assert.ok(dish(await menuAt("02"), 15), "Desmarcar el control de visibilidad recupera el platillo");
});

test("el detalle solo presenta promociones de su platillo y respeta las exclusiones", async () => {
  setup();
  const menu = await menuAt("02");
  const renderPromotions = id => renderToStaticMarkup(createElement(ItemPromotions, {
    offers: dish(menu, id).offers, unit: dish(menu, id).priceCents, amount: String,
  }));
  assert.match(renderPromotions(10), /Miércoles clásicas/);
  assert.doesNotMatch(renderPromotions(10), /Miércoles especiales/);
  assert.match(renderPromotions(11), /Miércoles especiales/);
  assert.doesNotMatch(renderPromotions(11), /Miércoles clásicas/);
  assert.equal(renderPromotions(12), "", "La limonada no muestra promociones de pizzas");
  assert.equal(menu.promotions.length, 2, "Los banners generales conservan ambas promociones");
});

test("el menú respeta fechas, hora local y fin exclusivo de la promoción", async () => {
  const records = setup();
  const control = records.find(record => record.id === uuid(27));
  Object.assign(control.options, { starts: "2026-12-04T12:00", ends: "2026-12-04T14:00", opens: "12:00", closes: "14:00" });
  const read = time => getMenu(new Date(`2026-12-04T${time}Z`), false, true);
  assert.equal(dish(await read("17:59:59"), 15), undefined);
  assert.ok(dish(await read("18:00:00"), 15));
  assert.equal(dish(await read("20:00:00"), 15), undefined);
});
