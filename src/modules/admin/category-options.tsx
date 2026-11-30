export type CategoryOption = { id: string; name: string; categoryId?: string | null };

export function CategoryOptions({ categories }: { categories: CategoryOption[] }) {
  return categories.filter(category => !category.categoryId).flatMap(parent => [
    <option key={parent.id} value={parent.id}>{parent.name}</option>,
    ...categories.filter(child => child.categoryId === parent.id).map(child =>
      <option key={child.id} value={child.id}>{"\u00a0\u00a0└ " + child.name}</option>),
  ]);
}
