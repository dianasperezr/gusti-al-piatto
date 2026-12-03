import "./helpers/render-components.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { promotion, matchesPromotion, visibleDuringPromotions } from "../src/modules/promotions/rules.ts";
import { applyOffers } from "../src/modules/promotions/offer-pricing.ts";
import { primaryItemPromotion } from "../src/modules/promotions/presentation.ts";
import { quoteCart } from "../src/modules/catalog/pricing.ts";
const { ItemPromotions } = await import("../src/modules/promotions/item-promotions.tsx");
const offer = (minimum = 2, amount = 1) => ({ id: "promo", name: `${minimum}×${amount}`, ...promotion.parse({ method: "multibuy", minimum, amount }) });
const item = (id = "dish", offers = [offer()]) => ({ id, priceCents: 12000, groups: [], offers });

test("2×1 y 3×2 cobran grupos completos y conservan unidades sobrantes", () => {
  for (const [quantity, total] of [[1, 12000], [2, 12000], [3, 24000], [4, 24000], [5, 36000]]) {
    assert.equal(applyOffers(12000, quantity, [offer()]).total, total);
  }
  for (const [quantity, total] of [[1, 12000], [2, 24000], [3, 24000], [4, 36000], [6, 48000], [7, 60000]]) {
    assert.equal(applyOffers(12000, quantity, [offer(3, 2)]).total, total);
  }
});

test("el 2×1 reúne variantes del mismo platillo, cobra adicionales y no mezcla platillos", () => {
  const pizza = { ...item(), groups: [{ name: "Tamaño", min: 1, max: 1, choices: [{ name: "Normal", cents: 0 }, { name: "Grande", cents: 3500 }] }] };
  const lines = [{ item: pizza, quantity: 1, selections: [{ group: "Tamaño", choices: ["Normal"] }] },
    { item: pizza, quantity: 1, selections: [{ group: "Tamaño", choices: ["Grande"] }] }];
  const quote = quoteCart(lines, "MXN", 20, "MXN");
  assert.equal(quote.reduce((sum, line) => sum + line.total, 0), 15500);
  assert.equal(quote.reduce((sum, line) => sum + line.discount, 0), 12000);
  assert.equal(quoteCart(lines, "USD", 20, "MXN").reduce((sum, line) => sum + line.total, 0), 775);
  const distinct = quoteCart([{ item: item("one"), quantity: 1, selections: [] }, { item: item("two"), quantity: 1, selections: [] }], "MXN", 20, "MXN");
  assert.equal(distinct.reduce((sum, line) => sum + line.discount, 0), 0);
});

test("las promociones no acumulables del mismo nivel eligen el mayor descuento", () => {
  const percent = { ...offer(), id: "percent", method: "percent", minimum: 1, amount: 10 };
  assert.equal(applyOffers(12000, 1, [offer(), percent]).total, 10800);
  assert.deepEqual(applyOffers(12000, 2, [percent, offer()]), { total: 12000, applied: ["2×1"] });
  assert.equal(applyOffers(12000, 2, [{ ...percent, amount: 80 }, offer()]).total, 4800);
  assert.equal(applyOffers(12000, 2, [{ ...percent, priority: 1 }, offer()]).total, 21600, "Conserva prioridad de promociones heredadas");
  assert.equal(applyOffers(12000, 2, [{ ...offer(), method: "availability" }]).total, 24000);
});

test("excluir la subcategoría Clásicas prevalece sobre incluir todas las pizzas", () => {
  const pizza = { targets: ["pizzas"], exclusions: ["clasicas"] };
  assert.equal(matchesPromotion(pizza, ["margarita", "pizzas", "clasicas"]), false);
  assert.equal(matchesPromotion(pizza, ["especial", "pizzas", "italianas"]), true);
  assert.equal(matchesPromotion(pizza, ["pasta", "pastas", null]), false);
  assert.equal(matchesPromotion({ targets: [], exclusions: ["pasta"] }, ["pasta", "pastas"]), false);
});

test("la disponibilidad programada solo controla los platillos seleccionados y deja alternativas vigentes", () => {
  const controls = [{ id: "viernes", targets: ["lasana"] }, { id: "domingo", targets: ["lasana"] }];
  assert.equal(visibleDuringPromotions(controls, new Set(), ["lasana"]), false);
  assert.equal(visibleDuringPromotions(controls, new Set(["domingo"]), ["lasana"]), true);
  assert.equal(visibleDuringPromotions(controls, new Set(), ["pizza"]), true);
  assert.equal(visibleDuringPromotions([], new Set(), ["lasana"]), true);
});

test("el servidor rechaza promociones inconsistentes y ocultamiento global", () => {
  for (const input of [{ method: "percent", amount: 0 }, { method: "percent", amount: 101 },
    { method: "multibuy", minimum: 2, amount: 2 }, { method: "multibuy", minimum: 3, amount: 1 },
    { hideOutside: true }, { method: "availability" }, { opens: "19:00" },
    { starts: "2026-12-03T12:00", ends: "2026-12-02T12:00" }]) assert.equal(promotion.safeParse(input).success, false);
  assert.equal(promotion.safeParse({ method: "availability", hideOutside: true, targets: ["58c4e858-06d8-4674-9979-69b4eca168ba"] }).success, true);
});

test("el detalle explica el beneficio, alcance, exclusiones y adicionales", () => {
  const html = renderToStaticMarkup(createElement(ItemPromotions, { offers: [{ ...offer(3, 2), name: "Miércoles de pizzas",
    scopeLabel: "Aplica en: Pizzas. Excepto: Clásicas", restrictions: "Válido en restaurante" }], unit: 12000, amount: value => String(value) }));
  for (const text of ["Promoción disponible", "3×2", "Lleva 3 y paga 2", "Excepto: Clásicas", "mismo platillo", "adicionales se cobran aparte", "Válido en restaurante", "No acumulable"]) assert.ok(html.includes(text), text);
});

test("el detalle muestra una sola promoción aunque haya copias aplicables al platillo", () => {
  const original = { ...offer(), id: "a", name: "Descuento original", method: "percent", minimum: 1, amount: 10 };
  const copy = { ...original, id: "b", name: "Descuento duplicado" };
  for (const offers of [[original, copy], [copy, original]]) {
    const html = renderToStaticMarkup(createElement(ItemPromotions, { offers, unit: 12000, amount: String }));
    assert.match(html, /Descuento original/);
    assert.doesNotMatch(html, /Descuento duplicado/);
    assert.equal((html.match(/<article>/g) ?? []).length, 1);
    assert.equal(offers.length, 2, "La selección visual conserva las promociones del carrito");
    assert.equal(applyOffers(12000, 1, offers).total, 10800);
  }
});

test("la promoción del detalle prioriza descuentos, prioridad y ahorro por unidad al cumplir el mínimo", () => {
  const percent = { ...offer(), id: "percent", method: "percent", minimum: 1, amount: 10 };
  const notice = { ...offer(), id: "notice", method: "notice", priority: 999 };
  assert.equal(primaryItemPromotion([percent, offer(), notice], 12000).id, "promo", "El 2×1 aparece antes de reunir dos unidades");
  assert.equal(primaryItemPromotion([offer(3, 2), { ...percent, amount: 40 }], 12000).id, "percent");
  assert.equal(primaryItemPromotion([offer(), { ...percent, priority: 1 }], 12000).id, "percent");
  assert.equal(primaryItemPromotion([{ ...offer(), method: "price", amount: 15000 }, percent], 12000).id, "promo");
  assert.equal(primaryItemPromotion([notice], 12000).id, "notice");
  assert.equal(primaryItemPromotion([], 12000), undefined);
});
