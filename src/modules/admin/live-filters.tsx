"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { CategoryOptions, type CategoryOption } from "./category-options";

export function LiveFilters({ path, filters, categories, typeChoices, products }: {
  path: string; filters: { q: string; estado: string; categoria: string; tipo: string };
  categories: CategoryOption[]; typeChoices: readonly (readonly [string, string])[]; products: boolean;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, navigate] = useTransition();
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    for (const [name, value] of Object.entries(filters)) {
      const field = form.current?.elements.namedItem(name);
      if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && document.activeElement !== field) field.value = value;
    }
  }, [filters]);
  function search(delay: number) {
    if (timer.current) clearTimeout(timer.current);
    if (!form.current) return;
    const params = new URLSearchParams();
    new FormData(form.current).forEach((value, key) => { if (typeof value === "string" && value.trim()) params.set(key, value.trim()); });
    timer.current = setTimeout(() => navigate(() => router.replace(path + (params.size ? "?" + params : ""), { scroll: false })), delay);
  }
  return <form ref={form} className="action-form record-filters" role="search" onSubmit={event => { event.preventDefault(); search(0); }}
    onChange={event => search(event.target instanceof HTMLInputElement ? 250 : 0)}>
    <label>Buscar<input type="search" name="q" defaultValue={filters.q} maxLength={120} placeholder="Escribe para buscar…" /></label>
    <label>Estado<select name="estado" defaultValue={filters.estado}>
      <option value="">Todos los vigentes</option><option value="published">Publicados</option><option value="draft">Borradores</option>
      <option value="active">Activos</option><option value="inactive">Inactivos</option><option value="featured">Destacados</option><option value="archive">Archivados</option>
    </select></label>
    {products && <label>Categoría<select name="categoria" defaultValue={filters.categoria}>
      <option value="">Todas</option><CategoryOptions categories={categories.filter(category => !category.categoryId)} />
    </select></label>}
    {typeChoices.length > 0 && <label>Tipo<select name="tipo" defaultValue={filters.tipo}>
      <option value="">Todos</option>{typeChoices.map(([value, title]) => <option value={value} key={value}>{title}</option>)}
    </select></label>}
    <span role="status" className="muted">{pending ? "Buscando…" : "Filtrado automático"}</span>
  </form>;
}
