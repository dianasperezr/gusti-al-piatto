import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { productStatus, statusFlags, statusFor } from "../src/modules/admin/product-status.ts";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "next/server": "export function after() {}",
    "@/modules/auth/session": "export async function requireUser() { return { id: 'editor' }; }",
    "@/lib/db": "export function db() { return globalThis.catalogStatusDb; }",
    "@/modules/catalog/menu-cache": "export function invalidatePublicMenu() {}",
    "next/cache": "export function revalidatePath() {}",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true } : nextResolve(specifier, context);
} });
const { manageContent, saveContent } = await import("../src/modules/admin/content-actions.ts");
const { StatusField } = await import("../src/modules/admin/status-field.tsx");
const id = "58c4e858-06d8-4674-9979-69b4eca168ba";
const secondId = "58c4e858-06d8-4674-9979-69b4eca168bb";
const sections = { horarios: "HOURS", promociones: "PROMOTION", paquetes: "COMBO", categorias: "CATEGORY", platillos: "PRODUCT" };

test("los estados heredados se interpretan sin activar borradores ni desactivados", () => {
  for (const published of [true, false]) for (const active of [true, false]) for (const featured of [true, false]) {
    const legacy = { published, active, featured };
    const expected = !active ? "inactive" : published ? "active" : "draft";
    assert.equal(statusFor(legacy), expected);
    const markup = renderToStaticMarkup(createElement(StatusField, { record: legacy }));
    assert.equal((markup.match(/<option /g) ?? []).length, 3);
    assert.ok(markup.includes(`value="${expected}" selected=""`));
    assert.ok(!markup.includes('type="checkbox"'));
  }
  assert.equal(statusFor(), "draft");
  for (const invalid of ["featured", "inactivePublished", "published", "", "__proto__"]) {
    assert.equal(productStatus.safeParse(invalid).success, false);
  }
});

function setup(records) {
  const writes = [];
  const copies = [];
  const tx = { $queryRaw: async () => [], content: {
    findMany: async () => records,
    findFirst: async () => records[0],
    aggregate: async () => ({ _max: { position: 4 } }),
    updateMany: async ({ data }) => { writes.push(data); records.forEach(record => Object.assign(record, data)); },
    update: async ({ where, data }) => { writes.push(data); return Object.assign(records.find(r=>r.id===where.id), data); },
    create: async ({ data }) => { copies.push(data); return { ...data, id: secondId }; },
  }, comboItem: { createMany: async () => {} }, contentMedia: { deleteMany: async () => {}, createMany: async () => {} }, audit: { create: async () => {} } };
  globalThis.catalogStatusDb = { $transaction: async callback => callback(tx) };
  return { writes, copies };
}

function record(kind) {
  return { id, kind, published: true, active: false, archivedAt: null, name: "Registro existente", description: "Conservar descripción",
    priceCents: 18900, usdCents: 1200, externalId: "sheet-42", position: 3, slug: "registro", categoryId: null, subcategoryId: null,
    mediaId: secondId, gallery: [{ contentId: id, mediaId: secondId, position: 0 }], comboItems: [{ comboId: id, productId: secondId, quantity: 2 }],
    options: { groups: [{ name: "Tamaño", choices: [{ name: "Grande", cents: 3000, mediaId: secondId }] }], ingredients: ["Tomate"],
      targets: [secondId], exclusions: [], days: [1, 3], opens: "12:00", closes: "22:00", priority: 5, hideOutside: true } };
}

test("los cambios individuales y en lote conservan datos y desactivan el pedido de platillos inactivos", async () => {
  for (const [section, kind] of Object.entries(sections)) {
    for (const count of [1, 2]) for (const [command, status] of [["activate", "active"], ["unpublish", "draft"], ["deactivate", "inactive"]]) {
      const entries = Array.from({ length: count }, (_, index) => ({ ...record(kind), id: index ? secondId : id }));
      const before = structuredClone(entries);
      const { writes } = setup(entries);
      const result = await manageContent(section, entries.map(entry => entry.id), command);
      assert.ok(result.success, result.error);
      const inactiveProduct = kind === "PRODUCT" && status === "inactive";
      assert.deepEqual(writes, inactiveProduct ? before.map(entry=>({ ...statusFlags(status), options: { ...entry.options, available: false } })) : [statusFlags(status)]);
      assert.deepEqual(entries, before.map(entry => ({ ...entry, ...statusFlags(status), ...(inactiveProduct ? { options: { ...entry.options, available: false } } : {}) })));
    }
  }
});

test("duplicar un desactivado crea un borrador y conserva configuración, precios y archivos", async () => {
  const source = record("PRODUCT");
  const before = structuredClone(source);
  const { copies } = setup([source]);
  assert.ok((await manageContent("platillos", [id], "duplicate")).success);
  assert.deepEqual(source, before);
  assert.equal(statusFor(copies[0]), "draft");
  for (const field of ["options", "priceCents", "usdCents", "mediaId"]) assert.deepEqual(copies[0][field], source[field]);
});

test("activar desde el listado respeta los requisitos de paquetes y avisos", async () => {
  for (const [section, kind] of [["paquetes", "COMBO"], ["avisos", "ANNOUNCEMENT"]]) {
    const entry = { ...record(kind), comboItems: [], mediaId: null };
    const { writes } = setup([entry]);
    assert.ok((await manageContent(section, [id], "activate")).error);
    assert.equal(writes.length, 0);
  }
});

test("guardar una promoción desactivada no la convierte en borrador ni borra sus reglas", async () => {
  const entry = { ...record("PROMOTION"), options: {} };
  const { writes } = setup([entry]);
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: entry.name, productStatus: "inactive", method: "percent", amount: "10", minimum: "1",
    priority: "5", stacking: "on", days: "3", opens: "12:00", closes: "22:00" })) form.set(key, value);
  const result = await saveContent("promociones", id, {}, form);
  assert.ok(result.success, result.error);
  assert.equal(statusFor(writes[0]), "inactive");
  assert.equal(writes[0].options.stacking, true);
  assert.equal(writes[0].options.priority, 5);
  assert.deepEqual(writes[0].options.days, [3]);
  assert.equal(writes[0].options.opens, "12:00");
});

test("editar un horario sin el campo de descripción conserva el texto existente", async () => {
  const entry = record("HOURS");
  const description = entry.description;
  const { writes } = setup([entry]);
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: entry.name, productStatus: "active", mode: "restaurant",
    opens: "12:00", closes: "22:00", days: "3" })) form.set(key, value);
  const result = await saveContent("horarios", id, {}, form);
  assert.ok(result.success, result.error);
  assert.equal(writes[0].description, description);
  assert.equal(writes[0].options.opens, "12:00");
  assert.deepEqual(writes[0].options.days, [3]);
});

test("guardar un platillo inactivo desmarca Disponible aunque el formulario lo envíe marcado",async()=>{
  const entry={...record("PRODUCT"),categoryId:null,mediaId:null,options:{available:true,groups:[],ingredients:[],details:'',nutrition:'Conservar'}};
  const {writes}=setup([entry]);
  const form=new FormData();
  for(const [key,value] of Object.entries({name:entry.name,productStatus:'inactive',price:'189',available:'on',groups:'',ingredients:'Tomate'}))form.set(key,value);
  const result=await saveContent('platillos',id,{},form);assert.ok(result.success,result.error);
  assert.equal(writes[0].active,false);assert.equal(writes[0].options.available,false);assert.equal(writes[0].options.nutrition,'Conservar');
  assert.equal(writes[0].priceCents,18900);
});
