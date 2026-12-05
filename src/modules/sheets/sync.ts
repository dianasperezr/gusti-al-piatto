import "server-only";
import { Client } from "pg";
import { db } from "@/lib/db";
import type { Content } from "@/generated/prisma/client";
import { SheetsApi } from "./google";
import { codeSchema, keys, formatCode, type Row } from "./model";
import { parseOptions } from "@/modules/admin/config";
import { decimalCents, parseGroups } from "@/modules/products/options";
import { statusFor } from "@/modules/admin/product-status";
import { z } from "zod";

type Patch = { sheetId: number; row: number; col: number; value: string };
type Grid = { sheetId: number; title: string; cells: string[][] };
export type Pending = { before: Grid[]; after: Grid[]; patches: Patch[]; clearedRows?: { sheetId: number; row: number }[]; previousBaseline?: unknown };
export const sameRow = (a: Row, b: Row) => keys.every(k => a[k] === b[k]) && a.categoryId === b.categoryId;
export const sheetTitle = (name: string) => name.replace(/[\[\]:*?/\\]/g, " ").slice(0, 100).trim();
const canonical = (cells: string[][]) => JSON.stringify(cells.map(row => { const r = [...row]; while (r.at(-1) === "") r.pop(); return r; }).reverse().filter((row, i, rows) => row.length || rows.slice(0, i).some(r => r.length)).reverse());

export async function withSheetsLock<T>(run: () => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    const lock = await client.query('SELECT pg_try_advisory_lock(672556) AS locked');
    if (!lock.rows[0].locked) throw new Error("Hay una sincronización en curso. Intenta de nuevo en unos segundos.");
    return await run();
  } finally { await client.end(); }
}
export function toRow(entry: Content, subcategory = ""): Row {
  const options = entry.kind === "PRODUCT" ? parseOptions("PRODUCT", entry.options) : null;
  return { categoryId: entry.categoryId ?? "", code: entry.sheetCode ? formatCode(entry.sheetCode) : "", name: entry.name, description: entry.description, subcategory,
    price: ((entry.priceCents ?? 0) / 100).toFixed(2), details: options?.details ?? "", ingredients: options?.ingredients.join(", ") ?? "",
    variants: options?.groups.map(g => [g.name, g.min, g.max, ...g.choices.map(c => `${c.name}=${(c.cents / 100).toFixed(2)}`)].join(" | ")).join("\n") ?? "",
    status: entry.archivedAt ? "archived" : statusFor(entry), available: options?.available ? "Sí" : "No" };
}
export function validateRow(row: Row) {
  z.string().trim().min(1).max(120).parse(row.name);
  z.string().max(2000).parse(row.description);
  z.string().max(2000).parse(row.details);
  z.string().max(120).parse(row.subcategory);
  decimalCents(row.price);
  parseGroups(row.variants);
  z.enum(["active", "draft", "inactive", "archived", "deleted"]).parse(row.status);
  z.enum(["Sí", "No"]).parse(row.available);
  if (row.code) codeSchema.parse(row.code);
}
export async function deliver(api: SheetsApi, pending: Pending) {
  const metadata = await api.metadata();
  const current = pending.before.map(grid => {
    const title = metadata.sheets.find(s => s.properties.sheetId === grid.sheetId)?.properties.title;
    if (!title) throw new Error("Restaura la pestaña eliminada para completar la entrega pendiente.");
    return { ...grid, title };
  });
  const cells = await api.readMany(current.map(g => g.title));
  current.forEach((g, i) => { g.cells = cells[i]; });
  const equal = (grids: Grid[]) => grids.every((grid, i) => grid.title === current[i].title && canonical(grid.cells) === canonical(current[i].cells));
  if (!equal(pending.after)) {
    if (!equal(pending.before)) throw new Error("Hay una entrega pendiente y la hoja cambió durante el envío. Pulsa «Escanear estructura» y aplica la revisión para reconciliar los cambios sin sobrescribirlos.");
    const renames = pending.after.filter((g, i) => g.title !== pending.before[i].title).map(g => ({ updateSheetProperties: { properties: { sheetId: g.sheetId, title: g.title }, fields: "title" } }));
    const clearRows = (pending.clearedRows ?? []).map(({ sheetId, row }) => ({ updateCells: {
      range: { sheetId, startRowIndex: row, endRowIndex: row + 1 }, fields: "userEnteredValue",
    } }));
    if (pending.patches.length || renames.length || clearRows.length) await api.request(":batchUpdate", { requests: [...renames, ...clearRows, ...pending.patches.map(p => ({ updateCells: {
      range: { sheetId: p.sheetId, startRowIndex: p.row, endRowIndex: p.row + 1, startColumnIndex: p.col, endColumnIndex: p.col + 1 },
      rows: [{ values: [{ userEnteredValue: { stringValue: p.value } }] }], fields: "userEnteredValue",
    } }))] });
  }
  await db().sheetsConnection.update({ where: { id: "main" }, data: { pending: {}, lastRun: new Date(), message: "Sincronización completada." } });
}

export { syncSheets } from "./sync-engine";
