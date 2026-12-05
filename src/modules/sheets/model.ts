import { z } from "zod";

export const fields = { code: "Identificador", name: "Nombre", description: "Descripción", subcategory: "Subcategoría", price: "Precio", details: "Detalles", ingredients: "Ingredientes", variants: "Variantes", status: "Estado", available: "Disponible" } as const;
export type Field = keyof typeof fields;
export const keys = Object.keys(fields) as Field[];
export const legacyColumns = Object.fromEntries(keys.map((key, index) => [key, index])) as Record<Field, number>;
export const sheetFields = { code: "Identificador", type: "Tipo", name: "Nombre", description: "Descripción corta", details: "Descripción completa", ingredients: "Ingredientes", price: "Precio", subcategory: "Subcategoría", status: "Estado", available: "Disponible", group: "Grupo de variante", min: "Mínimo", max: "Máximo", rowKey: "Clave de variante" } as const;
export type SheetField = keyof typeof sheetFields;
export const sheetKeys = Object.keys(sheetFields) as SheetField[];
export const defaultColumns = Object.fromEntries(sheetKeys.map((key, index) => [key, index]));
export const bindingSchema = z.object({ sheetId: z.number().int().nonnegative(), categoryId: z.string().min(1), headerRow: z.number().int().min(1).max(100), columns: z.record(z.string(), z.number().int().min(0).max(51)), version: z.number().int().min(1).max(2).default(1), headers: z.array(z.string()).max(52).default([]), manual: z.boolean().optional() }).refine(b => new Set(Object.values(b.columns)).size === Object.keys(b.columns).length, "Cada campo necesita una columna distinta.").refine(b => Object.keys(b.columns).every(k => [...sheetKeys, "variants"].includes(k)), "Campo de vinculación desconocido.");
export const bindingsSchema = z.array(bindingSchema).max(100);
export type Binding = z.infer<typeof bindingSchema>;
export type Row = Record<Field, string> & { categoryId?: string };
export type Snapshot = Record<string, Row>;
export const codeSchema = z.string().regex(/^\d{1,3}$/, "Usa un identificador de 1 a 3 números.").transform(Number).pipe(z.number().int().min(1).max(999));
export const formatCode = (n: number) => String(n).padStart(3, "0");
export function mergeRow(base: Row | undefined, local: Row, remote: Row) {
  const merged = { ...local };
  const conflicts: Field[] = [];
  for (const key of keys) {
    if (local[key] === remote[key]) continue;
    if (!base && !remote[key]) continue;
    if (base && local[key] === base[key]) merged[key] = remote[key];
    else if (!base || remote[key] !== base[key]) conflicts.push(key);
  }
  return { merged, conflicts };
}
export function columnName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : "A" + String.fromCharCode(65 + index - 26);
}
export function spreadsheetId(value: string) {
  const id = value.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/)?.[1] ?? value;
  return z.string().regex(/^[\w-]{20,150}$/, "Pega el enlace o ID de un archivo de Google Sheets.").parse(id);
}
