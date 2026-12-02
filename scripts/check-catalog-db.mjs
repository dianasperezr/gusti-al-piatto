import "dotenv/config";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { parseDatabaseUrl } from "../src/lib/database-url.ts";

if (process.env.NODE_ENV === "production") throw new Error("Ejecuta esta verificación en el entorno local.");
// Next resolves this marker when bundling. This CLI only imports server helpers.
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  return specifier === "server-only" ? { url: "data:text/javascript,export {};", shortCircuit: true } : nextResolve(specifier, context);
} });
const { moveCategory, deleteCatalogEntries } = await import("../src/modules/admin/catalog-mutations.ts");
const { variantImageInUse } = await import("../src/modules/media/variant-images.ts");
hooks.deregister();
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: parseDatabaseUrl(process.env.DATABASE_URL ?? ""), connectionTimeoutMillis: 5000 }) });
const rollback = new Error("ROLLBACK_CATALOG_CHECK");
try {
  await prisma.$transaction(async tx => {
    async function create(kind, data = {}) {
      const record = await tx.content.create({ data: { kind, name: "Verificación temporal de catálogo", options: {}, ...data } });
      return record;
    }
    const parent = await create("CATEGORY");
    const other = await create("CATEGORY");
    const child = await create("CATEGORY", { categoryId: parent.id });
    const product = await create("PRODUCT", { categoryId: parent.id, subcategoryId: child.id });
    const photo = "58c4e858-06d8-4674-9979-69b4eca168ba";
    const photoProduct = await create("PRODUCT", { options: { groups: [{ choices: [{ mediaId: photo }] }] } });
    assert.equal(await variantImageInUse(tx, photo), true, "Una foto de borrador sigue estando en uso");
    assert.equal(await variantImageInUse(tx, photo, true), false, "Una foto de borrador no es pública");
    await tx.content.update({ where: { id: photoProduct.id }, data: { published: true } });
    assert.equal(await variantImageInUse(tx, photo, true), true);
    await tx.content.update({ where: { id: photoProduct.id }, data: { active: false } });
    assert.equal(await variantImageInUse(tx, photo, true), false);
    await tx.content.update({ where: { id: photoProduct.id }, data: { active: true, archivedAt: new Date() } });
    assert.equal(await variantImageInUse(tx, photo, true), false);
    assert.equal(await variantImageInUse(tx, photo), true);
    const direct = await create("PRODUCT", { categoryId: parent.id });
    const location = async () => {
      const entry = await tx.content.findUniqueOrThrow({ where: { id: product.id } });
      return [entry.categoryId, entry.subcategoryId];
    };
    await moveCategory(tx, parent.id, null);
    assert.deepEqual(await location(), [parent.id, child.id], "Mover una raíz a su mismo nivel conserva sus subcategorías");
    await assert.rejects(moveCategory(tx, parent.id, other.id), /dos niveles/);
    await moveCategory(tx, child.id, other.id);
    assert.deepEqual(await location(), [other.id, child.id]);
    await moveCategory(tx, child.id, null);
    assert.deepEqual(await location(), [child.id, null]);
    await moveCategory(tx, child.id, parent.id);
    assert.deepEqual(await location(), [parent.id, child.id]);
    await assert.rejects(deleteCatalogEntries(tx, [parent.id]), /relación/);
    const combo = await create("COMBO", { comboItems: { create: { productId: direct.id, quantity: 2 } } });
    await assert.rejects(deleteCatalogEntries(tx, [direct.id]), /relación/);
    await deleteCatalogEntries(tx, [combo.id]);
    await deleteCatalogEntries(tx, [direct.id]);
    const hours = await create("HOURS");
    await tx.content.update({ where: { id: other.id }, data: { options: { scheduleId: hours.id } } });
    await assert.rejects(deleteCatalogEntries(tx, [hours.id]), /relación/);
    await tx.content.update({ where: { id: other.id }, data: { options: {} } });
    await deleteCatalogEntries(tx, [hours.id]);
    const promotion = await create("PROMOTION", { options: { targets: [product.id] } });
    await assert.rejects(deleteCatalogEntries(tx, [product.id]), /relación/);
    await tx.content.update({ where: { id: promotion.id }, data: { options: { exclusions: [product.id] } } });
    await assert.rejects(deleteCatalogEntries(tx, [product.id]), /relación/);
    await deleteCatalogEntries(tx, [promotion.id]);
    await deleteCatalogEntries(tx, [product.id]);
    await deleteCatalogEntries(tx, [parent.id, child.id]);
    assert.equal(await tx.content.count({ where: { id: { in: [parent.id, child.id] } } }), 0);
    throw rollback;
  }, { timeout: 20000 });
} catch (error) {
  if (error !== rollback) throw error;
} finally {
  await prisma.$disconnect();
}
console.log("Verificados movimientos, asociaciones, eliminación con dependencias y acceso a fotografías de variantes. Todos los datos temporales se revirtieron.");
