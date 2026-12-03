import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "@/modules/media/picker": "export function MediaPicker() { return null; }",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const [{ CatalogTargetPicker }, { ScheduleFields }, { PromotionFields }] = await Promise.all([
  import("../src/modules/admin/catalog-target-picker.tsx"),
  import("../src/modules/hours/schedule-fields.tsx"),
  import("../src/modules/promotions/fields.tsx"),
]);

const targets = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Pizzas", kind: "CATEGORY", context: "" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Margarita", kind: "PRODUCT", context: "Pizzas" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Combo familiar", kind: "COMBO", context: "" },
  { id: "44444444-4444-4444-8444-444444444444", name: "2x1 en pizzas", kind: "PROMOTION", context: "" },
];

test("el selector segmentado muestra solo el segmento activo y conserva todas las selecciones ocultas", () => {
  const html = renderToStaticMarkup(createElement(CatalogTargetPicker, {
    name: "targets",
    title: "Incluir",
    targets,
    initial: [targets[0].id, targets[1].id, targets[3].id],
  }));
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>Categorías/);
  assert.match(html, />Platillos<span class="target-segment-count">1<\/span>/);
  assert.match(html, />Paquetes<\/button>/);
  assert.match(html, />Promociones<span class="target-segment-count">1<\/span>/);
  assert.match(html, />Seleccionados<span class="target-segment-count">3<\/span>/);
  assert.match(html, />Pizzas<\/strong>/);
  assert.doesNotMatch(html, />Margarita<\/strong>/);
  assert.doesNotMatch(html, />Combo familiar<\/strong>/);
  for (const id of [targets[0].id, targets[1].id, targets[3].id]) {
    assert.match(html, new RegExp(`<input type="hidden" name="targets" value="${id}"`));
  }
});

test("horarios de menú usa el selector segmentado en lugar de un select múltiple plano", () => {
  const html = renderToStaticMarkup(createElement(ScheduleFields, {
    initial: {
      mode: "menu", date: "", days: [1, 2], opens: "08:00", closes: "12:00",
      targets: [targets[1].id], inside: "normal", outside: "unavailable", priority: 0, blockOutside: true,
    },
    targets,
  }));
  assert.doesNotMatch(html, /<select[^>]*name="targets"[^>]*multiple/);
  assert.match(html, /Aplicar al catálogo/);
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>Platillos/);
  assert.match(html, />Margarita<\/strong>/);
  assert.doesNotMatch(html, />Pizzas<\/strong>/);
});

test("promociones conserva los destinos y exclusiones segmentados sin modificar el catálogo", () => {
  const html = renderToStaticMarkup(createElement(PromotionFields, {
    record: {
      name: "Promo pizzas", description: "", mediaId: null, gallery: [], published: true, active: true,
      options: { method: "percent", amount: 15, targets: [targets[0].id], exclusions: [targets[1].id] },
    },
    media: [],
    targets: targets.slice(0, 3),
    timezone: "America/Mexico_City",
  }));
  assert.match(html, /name="targets" value="11111111-1111-4111-8111-111111111111"/);
  assert.match(html, /name="exclusions" value="22222222-2222-4222-8222-222222222222"/);
  assert.doesNotMatch(html, />Promociones</);
});
