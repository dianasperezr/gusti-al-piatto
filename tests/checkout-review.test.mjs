import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "@/modules/catalog/menu": "export async function getMenu() { return globalThis.gustiCheckoutTestMenu; }",
    "@/lib/db": "export function db() { throw new Error('La revisión no debe escribir en la base'); }",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const [{ checkout }, { orderBody }, { parseOptions }] = await Promise.all([
  import("../src/modules/orders/server.ts"), import("../src/modules/orders/checkout.ts"), import("../src/modules/admin/config.ts"),
]);
const id = "58c4e858-06d8-4674-9979-69b4eca168ba";
const item = { id, name: "Pizza", available: true, kind: "PRODUCT", priceCents: 12000, groups: [], offers: [], components: [] };
function menu(contact = {}, extra = {}) {
  return { items: [item], visual: null, orderOpen: true, base: "MXN", rate: 18, money: parseOptions("CURRENCY", {}),
    contact: parseOptions("CONTACT", { ordering: false, whatsapp: "525555555555", address: "", phone: "", instagram: "", facebook: "", timezone: "America/Mexico_City", ...contact }), ...extra };
}
const input = orderBody.parse({ currency: "MXN", name: "Ana Pérez", lines: [{ id, quantity: 2 }] });

for (const [name, setup] of [
  ["solicitudes desactivadas", menu()],
  ["WhatsApp sin configurar", menu({ ordering: true, whatsapp: "" })],
  ["fuera de horario", menu({ ordering: true }, { orderOpen: false })],
]) test(`permite revisar, pero impide confirmar con ${name}`, async () => {
  globalThis.gustiCheckoutTestMenu = setup;
  const response = await checkout(input);
  assert.equal(response.status, 200);
  const quote = await response.json();
  assert.equal(quote.summary.total, 24000);
  assert.ok(quote.submissionError);
  assert.equal(quote.url, undefined);
  const confirmation = await checkout({ ...input, confirmation: { id: quote.id, fingerprint: quote.fingerprint } });
  assert.equal(confirmation.status, 409);
});

test("la confirmación habilitada genera el enlace después de revisar", async () => {
  globalThis.gustiCheckoutTestMenu = menu({ ordering: true });
  const quote = await (await checkout(input)).json();
  assert.equal(quote.submissionError, undefined);
  const response = await checkout({ ...input, confirmation: { id: quote.id, fingerprint: quote.fingerprint } });
  assert.equal(response.status, 200);
  assert.match((await response.json()).url, /^https:\/\/wa\.me\//);
});

test("revisar sigue rechazando carrito desactivado y artículos no disponibles", async () => {
  globalThis.gustiCheckoutTestMenu = menu({ cartEnabled: false });
  assert.equal((await checkout(input)).status, 409);
  globalThis.gustiCheckoutTestMenu = menu({}, { items: [{ ...item, available: false }] });
  assert.equal((await checkout(input)).status, 409);
});
