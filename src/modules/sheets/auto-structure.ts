import "server-only";
import { db } from "@/lib/db";
import type { SheetsConnection } from "@/generated/prisma/client";
import { SheetsApi } from "./google";
import { bindingsSchema } from "./model";
import { columnMoves, detectLayout, headersOf, normalize, type Layout } from "./layout";
import { asJson, inspectWorkbook, type Structure } from "./scan";

function requireFields(layout: Layout | null, previous: Layout, title: string): asserts layout is Layout {
  if (!layout || Object.keys(previous.columns).some(k => layout.columns[k] == null)) throw new Error(`La estructura de «${title}» tiene encabezados faltantes o no reconocidos. Pulsa «Escanear estructura» para revisarlos; no se importaron datos.`);
}
export async function autoAdaptStructure(config: SheetsConnection, api: SheetsApi, observed: Awaited<ReturnType<typeof inspectWorkbook>>) {
  const structure = config.structure as unknown as Structure;
  const bindings = bindingsSchema.parse(config.bindings);
  const template = observed.grids.find(g => g.sheetId === structure.template.sheetId);
  if (!template || normalize(template.title) !== "plantilla") throw new Error("No se encuentra la hoja Plantilla. Escanea la estructura antes de continuar.");
  const templateChanged = JSON.stringify(headersOf(template.cells, structure.template.headerRow)) !== JSON.stringify(structure.template.headers);
  const target = templateChanged ? detectLayout(template.cells) : structure.template;
  requireFields(target, structure.template, template.title);
  const changes = [];
  const requests: ReturnType<typeof columnMoves> = [];
  for (const binding of bindings) {
    const grid = observed.grids.find(g => g.sheetId === binding.sheetId);
    if (!grid) throw new Error("Una pestaña vinculada desapareció. Escanea la estructura antes de continuar.");
    if (normalize(grid.title) === "plantilla") throw new Error("Plantilla no puede vincularse como categoría. Escanea la estructura para retirar ese vínculo.");
    const changed = JSON.stringify(headersOf(grid.cells, binding.headerRow)) !== JSON.stringify(binding.headers);
    if (!templateChanged && !changed) continue;
    const layout = detectLayout(grid.cells);
    requireFields(layout, binding, grid.title);
    if (templateChanged) {
      const size = observed.metadata.sheets.find(s => s.properties.sheetId === grid.sheetId)!.properties.gridProperties.columnCount;
      requests.push(...columnMoves(grid.sheetId, layout, target, size));
    }
    changes.push(grid.title);
    Object.assign(binding, layout);
  }
  if (!templateChanged && !changes.length) return { config, observed };
  // Headers are rechecked before the atomic move; intervening value edits move with their columns.
  const ids = [template.sheetId, ...bindings.map(b => b.sheetId)];
  const latest = await inspectWorkbook(api, ids);
  for (const grid of observed.grids) {
    const current = latest.grids.find(g => g.sheetId === grid.sheetId);
    const layout = grid.sheetId === template.sheetId ? target : bindings.find(b => b.sheetId === grid.sheetId)!;
    if (!current || JSON.stringify(headersOf(current.cells, layout.headerRow)) !== JSON.stringify(headersOf(grid.cells, layout.headerRow))) throw new Error("Los encabezados cambiaron durante la adaptación. Se revisarán de nuevo en el siguiente ciclo.");
  }
  if (requests.length) await api.request(":batchUpdate", { requests });
  const updated = requests.length ? await inspectWorkbook(api, ids) : latest;
  for (const binding of bindings) {
    const grid = updated.grids.find(g => g.sheetId === binding.sheetId)!;
    const layout = detectLayout(grid.cells);
    requireFields(layout, binding, grid.title);
    if (templateChanged && Object.entries(target.columns).some(([key, column]) => layout.columns[key] !== column)) throw new Error("La plantilla cambió durante la adaptación. Escanea los campos antes de continuar.");
    Object.assign(binding, layout);
  }
  const saved = await db().sheetsConnection.update({ where: { id: "main" }, data: {
    structure: asJson({ version: 2, template: { ...target, sheetId: template.sheetId } }), bindings: asJson(bindings),
    scan: asJson({ appliedAt: new Date().toISOString(), summary: [`Adaptación automática: ${templateChanged ? "nuevo orden de Plantilla aplicado a las categorías" : "columnas reconocidas en " + changes.join(", ")}. Los valores se conservaron.`] }),
  } });
  return { config: saved, observed: updated };
}
