import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "@/modules/auth/session": "export async function requireUser() { if (!globalThis.priceTest.authorized) throw new Error('Sin sesión'); return { id: 'editor' }; }",
    "@/lib/db": "export function db() { return globalThis.priceTest.db; }",
    "@/modules/catalog/menu-cache": "export function invalidatePublicMenu() { globalThis.priceTest.invalidated = true; }",
    "next/cache": "export function revalidatePath(path) { globalThis.priceTest.path = path; }",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const { saveProductPrice } = await import("../src/modules/admin/product-price-action.ts");
const id = "58c4e858-06d8-4674-9979-69b4eca168ba";
function setup({ base = "MXN", priceCents = 1500, exists = true, authorized = true } = {}) {
  const state = { authorized, writes: [], audit: [], invalidated: false };
  const tx = { $queryRaw: async () => [], content: {
    findFirst: async ({ where }) => {
      assert.deepEqual(where, { id, kind: "PRODUCT", archivedAt: null });
      return exists ? { name: "Pizza", priceCents } : null;
    },
    findUnique: async () => ({ options: { base, rate: 18, direction: "mxn-per-usd" } }),
    update: async args => state.writes.push(args),
  }, audit: { create: async args => state.audit.push(args) } };
  state.db = { $transaction: async callback => callback(tx) };
  globalThis.priceTest = state;
  return state;
}

test("la edición rápida cambia solo el precio y registra al editor", async () => {
  const state = setup();
  assert.ok((await saveProductPrice(id, "125.50")).success);
  assert.deepEqual(state.writes, [{ where: { id }, data: { priceCents: 12550 } }]);
  assert.equal(state.audit[0].data.userId, "editor");
  assert.equal(state.invalidated, true);
  assert.equal(state.path, "/admin/platillos");
});

test("la edición en MXN convierte a la base heredada y conserva el importe sin cambios", async () => {
  let state = setup({ base: "USD", priceCents: 101 });
  assert.ok((await saveProductPrice(id, "18.18")).success);
  assert.equal(state.writes[0].data.priceCents, 101);
  state = setup({ base: "USD" });
  assert.ok((await saveProductPrice(id, "180.00")).success);
  assert.equal(state.writes[0].data.priceCents, 1000);
});

test("rechaza precios inválidos, registros no editables y peticiones sin sesión", async () => {
  for (const amount of ["", "-1", "1.234", "1000001", "NaN"]) {
    const state = setup();
    assert.ok((await saveProductPrice(id, amount)).error, amount);
    assert.equal(state.writes.length, 0);
  }
  const missing = setup({ exists: false });
  assert.ok((await saveProductPrice(id, "10")).error);
  assert.equal(missing.writes.length, 0);
  const unauthorized = setup({ authorized: false });
  await assert.rejects(saveProductPrice(id, "10"), /Sin sesión/);
  assert.equal(unauthorized.writes.length, 0);
});
