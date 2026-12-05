import "server-only";
import { db } from "@/lib/db";
import type { Prisma, SheetsConnection } from "@/generated/prisma/client";
import { SheetsApi } from "./google";
import { bindingsSchema, type Binding } from "./model";
import { completeLayout, detectLayout, emptyLayout, headersOf, layoutFingerprint, normalize, type Grid, type Layout } from "./layout";

export const uncategorized = "__uncategorized__";
export const asJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export type Structure = { template: Layout & { sheetId: number }; version: 2 };
export type Scan = { token: string; bindings: Binding[]; structure: Structure; summary: string[]; grids: Grid[] };
export async function inspectWorkbook(api: SheetsApi, sheetIds?: number[]) {
  const metadata = await api.metadata();
  if (metadata.sheets.length > 100) throw new Error("El archivo supera 100 pestañas. Usa un archivo exclusivo para el catálogo.");
  const sheets = metadata.sheets.filter(s => !sheetIds || sheetIds.includes(s.properties.sheetId));
  const values = await api.readMany(sheets.map(s => s.properties.title));
  const grids = sheets.map((s, i) => ({ sheetId: s.properties.sheetId, title: s.properties.title, cells: values[i] }));
  return { metadata, grids };
}
export async function buildScan(config: SheetsConnection, api: SheetsApi): Promise<Scan> {
  const { grids } = await inspectWorkbook(api);
  const templates = grids.filter(g => normalize(g.title) === "plantilla");
  if (templates.length !== 1) throw new Error("Debe existir una sola pestaña llamada «Plantilla». Se usa como referencia y no como categoría.");
  const template = templates[0];
  const templateLayout = completeLayout(detectLayout(template.cells) ?? (!template.cells.some(r => r.some(Boolean)) ? emptyLayout() : (() => { throw new Error("La plantilla necesita encabezados Identificador y Nombre para reconocer sus campos."); })()));
  const previous = bindingsSchema.parse(config.bindings);
  const categories = await db().content.findMany({ where: { kind: "CATEGORY", categoryId: null }, select: { id: true, name: true } });
  const bindings: Binding[] = [], summary: string[] = [];
  for (const grid of grids.filter(g => g.sheetId !== template.sheetId)) {
    const prior = previous.find(b => b.sheetId === grid.sheetId);
    const matches = categories.filter(c => normalize(c.name) === normalize(grid.title));
    const categoryId = prior?.categoryId ?? (normalize(grid.title) === "sincategoria" ? uncategorized : matches.length === 1 ? matches[0].id : "");
    if (!categoryId) { summary.push(`«${grid.title}»: sin vínculo; se conserva sin modificar. Selecciona su categoría manualmente.`); continue; }
    const detected = prior?.manual && JSON.stringify(prior.headers) === JSON.stringify(headersOf(grid.cells, prior.headerRow))
      ? { headerRow: prior.headerRow, columns: prior.columns, headers: prior.headers } : detectLayout(grid.cells);
    const blank = !grid.cells.some(r => r.some(Boolean));
    if (!detected && !blank) throw new Error(`No se reconocen los encabezados de «${grid.title}». No se sobrescribirán sus datos: incluye Identificador y Nombre y vuelve a escanear.`);
    const layout = completeLayout(detected ?? templateLayout);
    bindings.push({ ...layout, sheetId: grid.sheetId, categoryId, version: 2 });
    summary.push(`«${grid.title}»: encabezados en fila ${layout.headerRow}; ${blank ? "se completará desde la plantilla" : "campos reconocidos por sus nombres"}.`);
  }
  summary.unshift(`Plantilla: fila ${templateLayout.headerRow}; ${templateLayout.headers.length} columnas. Se completarán los encabezados faltantes sin desplazar datos.`);
  return { token: layoutFingerprint(grids), bindings, structure: { template: { ...templateLayout, sheetId: template.sheetId }, version: 2 }, summary, grids };
}
export async function applyScan(config: SheetsConnection, api: SheetsApi, scan: Scan) {
  const pending = config.pending as { previousBaseline?: unknown };
  if (Object.keys(pending).length && !pending.previousBaseline) throw new Error("Hay una entrega anterior pendiente. Reintenta esa entrega antes de aplicar un nuevo escaneo.");
  const current = await inspectWorkbook(api);
  if (layoutFingerprint(current.grids) !== scan.token) throw new Error("La estructura volvió a cambiar. Escanea de nuevo antes de aplicar la propuesta.");
  const requests: unknown[] = [];
  for (const layout of [scan.structure.template, ...scan.bindings]) {
    const original = current.grids.find(g => g.sheetId === layout.sheetId)!;
    const sheet = current.metadata.sheets.find(s => s.properties.sheetId === layout.sheetId)!.properties;
    if (sheet.gridProperties.columnCount < layout.headers.length) requests.push({ appendDimension: { sheetId: layout.sheetId, dimension: "COLUMNS", length: layout.headers.length - sheet.gridProperties.columnCount } });
    if (!original.cells.some(r => r.some(Boolean)) && layout.sheetId !== scan.structure.template.sheetId) requests.push({ copyPaste: { source: { sheetId: scan.structure.template.sheetId, startRowIndex: 0, endRowIndex: scan.structure.template.headerRow, startColumnIndex: 0, endColumnIndex: Math.min(sheet.gridProperties.columnCount, scan.structure.template.headers.length) }, destination: { sheetId: layout.sheetId, startRowIndex: 0, endRowIndex: layout.headerRow, startColumnIndex: 0, endColumnIndex: Math.min(sheet.gridProperties.columnCount, scan.structure.template.headers.length) }, pasteType: "PASTE_FORMAT" } });
    layout.headers.forEach((value, col) => {
      if ((original.cells[layout.headerRow - 1]?.[col] ?? "") === value) return;
      if (original.cells[layout.headerRow - 1]?.[col]) throw new Error("Un encabezado cambió durante el escaneo. Vuelve a escanear.");
      requests.push({ updateCells: { range: { sheetId: layout.sheetId, startRowIndex: layout.headerRow - 1, endRowIndex: layout.headerRow, startColumnIndex: col, endColumnIndex: col + 1 }, rows: [{ values: [{ userEnteredValue: { stringValue: value } }] }], fields: "userEnteredValue" } });
    });
  }
  if (requests.length) await api.request(":batchUpdate", { requests });
  await db().sheetsConnection.update({ where: { id: "main" }, data: {
    bindings: asJson(scan.bindings), structure: asJson(scan.structure),
    ...(Object.keys(pending).length ? { baseline: asJson(pending.previousBaseline), pending: {} } : {}),
    scan: asJson({ summary: scan.summary, appliedAt: new Date().toISOString(), ...(Object.keys(pending).length ? { recovery: config.pending } : {}) }),
    message: "Estructura revisada. Las vinculaciones se actualizaron sin borrar datos. Ya puedes sincronizar.",
  } });
}
export function checkTemplate(structure: Structure, grids: Grid[]) {
  const grid = grids.find(g => g.sheetId === structure.template.sheetId);
  if (!grid || normalize(grid.title) !== "plantilla" || JSON.stringify(headersOf(grid.cells, structure.template.headerRow)) !== JSON.stringify(structure.template.headers)) throw new Error("La hoja Plantilla cambió. Pulsa «Escanear estructura» para revisar los campos antes de sincronizar.");
}
