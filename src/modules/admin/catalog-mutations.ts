import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { validateCategoryMove } from "./category-tree.ts";

export async function moveCategory(tx: Prisma.TransactionClient, id: string, parentId: string | null) {
  const categories = await tx.content.findMany({ where: { kind: "CATEGORY" }, select: { id: true, categoryId: true, archivedAt: true } });
  validateCategoryMove(categories, id, parentId);
  if (categories.find(category => category.id === id)?.categoryId === parentId) return;
  if (parentId && categories.find(category => category.id === parentId)?.archivedAt) {
    throw new Error("Selecciona una categoría que no esté archivada.");
  }
  await tx.content.update({ where: { id, kind: "CATEGORY", archivedAt: null }, data: { categoryId: parentId } });
  await tx.content.updateMany({
    where: { kind: "PRODUCT", OR: [{ categoryId: id }, { subcategoryId: id }] },
    data: { categoryId: parentId ?? id, subcategoryId: parentId ? id : null },
  });
}

export async function deleteCatalogEntries(tx: Prisma.TransactionClient, ids: string[]) {
  const dependent = await tx.content.findFirst({
    where: { id: { notIn: ids }, OR: [{ categoryId: { in: ids } }, { subcategoryId: { in: ids } },
      { comboItems: { some: { productId: { in: ids } } } },
      ...ids.flatMap(id => [{ options: { path: ["scheduleId"], equals: id } }, { options: { path: ["targets"], array_contains: [id] } },
        { options: { path: ["exclusions"], array_contains: [id] } }]),
    ] }, select: { name: true },
  });
  if (dependent) throw new Error(`Revisa «${dependent.name}»: usa un registro seleccionado. Retira esa relación antes de eliminarlo.`);
  // Remove children first to respect the category foreign keys when a whole branch is selected.
  await tx.content.deleteMany({ where: { id: { in: ids }, categoryId: { not: null } } });
  await tx.content.deleteMany({ where: { id: { in: ids } } });
}
