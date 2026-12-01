export type CategoryNode = { id: string; categoryId?: string | null };

export function categoryTree<T extends CategoryNode>(categories: T[]): T[] {
  const ids = new Set(categories.map(category => category.id));
  return categories.filter(category => !category.categoryId || !ids.has(category.categoryId))
    .flatMap(parent => [parent, ...categories.filter(child => child.categoryId === parent.id)]);
}

export function validateCategoryMove(categories: CategoryNode[], id: string, parentId: string | null) {
  if (!categories.some(category => category.id === id)) throw new Error("Selecciona una categoría válida.");
  if (!parentId) return;
  const parent = categories.find(category => category.id === parentId);
  if (parentId === id || !parent || parent.categoryId) throw new Error("Selecciona una categoría principal distinta como destino.");
  if (categories.some(category => category.categoryId === id)) {
    throw new Error("Revisa las subcategorías: muévelas primero. Se admiten dos niveles de categorías.");
  }
}
