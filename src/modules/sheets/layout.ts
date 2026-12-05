import { createHash } from "node:crypto";
import { defaultColumns, fields, sheetFields, sheetKeys, type Binding } from "./model.ts";

export type Grid = { sheetId: number; title: string; cells: string[][] };
export type Layout = { headerRow: number; columns: Record<string, number>; headers: string[] };
export const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const aliases: Record<string, string> = {
  id: "code", identificador: "code", codigo: "code", tipo: "type", nombre: "name", nombreplatillo: "name",
  descripcion: "description", descripcioncorta: "description", descripcionlarga: "details", descripcioncompleta: "details", detalles: "details",
  ingredientes: "ingredients", precio: "price", preciomxn: "price", subcategoria: "subcategory", estado: "status", disponible: "available",
  grupo: "group", grupodevariante: "group", minimo: "min", maximo: "max", clavedevariante: "rowKey", variantes: "variants",
};
export function headersOf(cells: string[][], row: number) {
  const headers = [...cells[row - 1] ?? []]; while (headers.at(-1) === "") headers.pop(); return headers;
}
export function detectLayout(cells: string[][]): Layout | null {
  let found: Layout | null = null;
  for (let row = 0; row < Math.min(cells.length, 100); row++) {
    const headers = headersOf(cells, row + 1), columns: Record<string, number> = {};
    let duplicate = false;
    headers.forEach((label, index) => { const key = aliases[normalize(label)]; if (key) { if (key in columns) duplicate = true; columns[key] = index; } });
    if (!Object.hasOwn(columns, "code") || !Object.hasOwn(columns, "name")) continue;
    if (duplicate) throw new Error(`Encabezados duplicados en la fila ${row + 1}. Renombra los campos antes de escanear.`);
    if (found) throw new Error("Hay más de una fila de encabezados. Conserva una sola tabla por pestaña.");
    found = { headerRow: row + 1, columns, headers };
  }
  return found;
}
export function completeLayout(layout: Layout): Layout {
  const result = structuredClone(layout);
  for (const key of sheetKeys) if (result.columns[key] == null) {
    if (result.headers.length >= 52) throw new Error("No hay columnas libres en A:AZ para completar la plantilla.");
    result.columns[key] = result.headers.length; result.headers.push(sheetFields[key]);
  }
  return result;
}
export const emptyLayout = (): Layout => ({ headerRow: 1, columns: { ...defaultColumns }, headers: Object.values(sheetFields) });
export function layoutFingerprint(grids: Grid[]) {
  return createHash("sha256").update(JSON.stringify(grids.map(g => ({ sheetId: g.sheetId, title: g.title, layout: detectLayout(g.cells), empty: !g.cells.some(r => r.some(Boolean)) })))).digest("hex");
}
export function assertStructure(binding: Binding, grid: Grid) {
  if (binding.version !== 2) return;
  if (JSON.stringify(headersOf(grid.cells, binding.headerRow)) !== JSON.stringify(binding.headers)) throw new Error(`La estructura de «${grid.title}» cambió. Pulsa «Escanear estructura» y revisa las columnas antes de continuar. No se importaron datos.`);
}
export function missingHeaders(layout: Layout) {
  return sheetKeys.filter(key => layout.columns[key] == null).map(key => sheetFields[key]);
}
export function labelFor(key: string) {
  return (sheetFields as Record<string, string>)[key] ?? (fields as Record<string, string>)[key] ?? key;
}

// Move whole columns, including notes, formulas and formatting; never rewrite cell values.
export function columnMoves(sheetId: number, current: Layout, target: Layout, columnCount: number) {
  const order = Array.from({ length: columnCount }, (_, index) => index);
  const desired: (number | undefined)[] = Array(columnCount).fill(undefined);
  const requests: { moveDimension: { source: { sheetId: number; dimension: "COLUMNS"; startIndex: number; endIndex: number }; destinationIndex: number } }[] = [];
  for (const [key, to] of Object.entries(target.columns)) {
    if (current.columns[key] == null) throw new Error(`Falta el encabezado «${labelFor(key)}». Revisa los campos antes de adaptar la plantilla.`);
    if (to >= columnCount) throw new Error("Agrega espacio para las columnas de la plantilla antes de sincronizar.");
    desired[to] = current.columns[key];
  }
  // Fill gaps with unmanaged columns in their original relative order.
  const remaining = order.filter(index => !desired.includes(index));
  for (let to = 0; to < columnCount; to++) desired[to] ??= remaining.shift()!;
  for (let to = 0; to < columnCount; to++) {
    const from = order.indexOf(desired[to]!);
    if (from === to) continue;
    requests.push({ moveDimension: { source: { sheetId, dimension: "COLUMNS", startIndex: from, endIndex: from + 1 }, destinationIndex: from < to ? to + 1 : to } });
    order.splice(to, 0, order.splice(from, 1)[0]);
  }
  return requests;
}
