import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "next/server": "export function after() {}",
    "@/modules/auth/session": "export async function requireUser() { if (!globalThis.promotionSave.authorized) throw new Error('Sin sesión'); return { id: 'editor' }; }",
    "@/lib/db": "export function db() { return globalThis.promotionSave.db; }",
    "@/modules/catalog/menu-cache": "export function invalidatePublicMenu() { globalThis.promotionSave.invalidated = true; }",
    "next/cache": "export function revalidatePath() {}",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const { saveContent } = await import("../src/modules/admin/content-actions.ts");
const id = "58c4e858-06d8-4674-9979-69b4eca168ba";
const excluded = "58c4e858-06d8-4674-9979-69b4eca168bb";
function setup({ authorized = true, validReferences = true } = {}) {
  const state = { authorized, writes: [], audit: [], invalidated: false };
  const tx = { $queryRaw: async () => [], content: {
    count: async ({ where }) => validReferences ? where.id.in.length : 0,
    aggregate: async () => ({ _max: { position: 2 } }),
    create: async ({ data }) => { state.writes.push(data); return { id, ...data }; },
  }, audit: { create: async ({ data }) => state.audit.push(data) }, contentMedia: { deleteMany: async () => {}, createMany: async () => {} } };
  state.db = { $transaction: async callback => callback(tx) };
  globalThis.promotionSave = state;
  return state;
}
function fields(extra = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: "Miércoles de pizzas", method: "multibuy", minimum: "3", amount: "2", priority: "0", stacking: "", hideOutside: "",
    productStatus: "active", promotionScope: "selected", targets: id, exclusions: excluded, days: "3", ...extra })) form.append(key, value);
  return form;
}

test("el formulario guarda 3×2 con exclusiones, días, activación e invalidación del menú", async () => {
  const state = setup();
  const result = await saveContent("promociones", null, {}, fields());
  assert.ok(result.success, result.error);
  assert.equal(state.writes[0].kind, "PROMOTION");
  assert.equal(state.writes[0].published, true);
  assert.equal(state.writes[0].active, true);
  assert.deepEqual(state.writes[0].options.targets, [id]);
  assert.deepEqual(state.writes[0].options.exclusions, [excluded]);
  assert.deepEqual(state.writes[0].options.days, [3]);
  assert.equal(state.writes[0].options.minimum, 3);
  assert.equal(state.writes[0].options.amount, 2);
  assert.equal(state.invalidated, true);
  assert.equal(state.audit[0].userId, "editor");
});

test("el servidor exige sesión, selección y referencias válidas antes de guardar", async () => {
  for (const config of [{ authorized: false }, { validReferences: false }, {}]) {
    const state = setup(config);
    const form = fields();
    if (config.authorized === false) await assert.rejects(saveContent("promociones", null, {}, form), /Sin sesión/);
    else {
      if (config.validReferences !== false) form.delete("targets");
      assert.ok((await saveContent("promociones", null, {}, form)).error);
    }
    assert.equal(state.writes.length, 0);
  }
});

test("guarda textos del banner, distingue vacío de automático y mantiene el descuento", async () => {
  const state = setup();
  const result = await saveContent("promociones", null, {}, fields({ bannerEyebrowMode: "custom", bannerEyebrow: "",
    bannerTitleMode: "custom", bannerTitle: "Miércoles juntos", bannerBenefitMode: "custom", bannerBenefit: "Comparte más",
    bannerConditionsMode: "custom", bannerConditions: "Elige tu pasta favorita" }));
  assert.ok(result.success, result.error);
  const saved = state.writes[0].options;
  assert.equal(saved.bannerEyebrow, "");
  assert.equal(saved.bannerConditions, undefined);
  assert.equal(saved.bannerTitle, undefined);
  assert.equal(saved.bannerBenefit, undefined);
  assert.equal(saved.minimum, 3);
  assert.equal(saved.amount, 2);
  const auto = setup();
  assert.ok((await saveContent("promociones", null, {}, fields({ bannerConditionsMode: "auto", bannerConditions: "Anterior" }))).success);
  assert.equal(auto.writes[0].options.bannerConditions, undefined);
});

test("desactivar el registro conserva su regla de visibilidad y retirar programación limpia los días", async () => {
  const state = setup();
  const form = fields({ method: "availability", minimum: "1", amount: "0", hideOutside: "on", starts: "", ends: "", opens: "", closes: "" });
  form.set("productStatus", "inactive"); form.delete("days");
  assert.ok((await saveContent("promociones", null, {}, form)).success);
  assert.equal(state.writes[0].published, false);
  assert.equal(state.writes[0].active, false);
  assert.equal(state.writes[0].options.hideOutside, true);
  assert.deepEqual(state.writes[0].options.days, []);
});
