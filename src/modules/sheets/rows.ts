import { createHash } from "node:crypto";
import { codeSchema, formatCode, keys, sheetKeys, type Binding, type Row } from "./model.ts";
import { normalize } from "./layout.ts";
import { sheetStatus, availabilityForStatus } from "./status.ts";
import { decimalCents, optionGroups, parseGroups, type OptionGroup } from "../products/options.ts";

export type WireRow = { index: number; values: Record<string, string>; variant: boolean };
export const variantKey = (code: string, group: string, name: string) => createHash("sha256").update(JSON.stringify([code, group, name])).digest("hex").slice(0, 16);
export const groupsText = (groups: OptionGroup[]) => groups.map(g => [g.name, g.min, g.max, ...g.choices.map(c => `${c.name}=${(c.cents / 100).toFixed(2)}`)].join(" | ")).join("\n");
export function parseWireRows(cells: string[][], binding: Binding): WireRow[] {
  const result: WireRow[] = [];
  for (let index = binding.headerRow; index < cells.length; index++) {
    const values = Object.fromEntries(Object.entries(binding.columns).map(([key, col]) => [key, cells[index][col]?.trim() ?? ""]));
    if (!Object.values(values).some(Boolean)) continue;
    if (Object.values(values).some(v => v.startsWith("="))) throw new Error(`Fila ${index + 1}: usa valores, no fórmulas, en las columnas vinculadas.`);
    const type = normalize(values.type ?? "");
    if (!["", "principal", "platillo", "platilloprincipal", "variante"].includes(type)) throw new Error(`Fila ${index + 1}: Tipo debe ser Principal o Variante.`);
    const variant = type === "variante";
    if (values.code) values.code = formatCode(codeSchema.parse(values.code));
    if (variant && !values.code) throw new Error(`Fila ${index + 1}: la variante necesita el identificador de su platillo en A.`);
    if (values.status) values.status = sheetStatus.parse(values.status);
    if (values.price && values.status !== "deleted") values.price = (decimalCents(values.price) / 100).toFixed(2);
    result.push({ index, values, variant });
  }
  const variants = result.filter(r => r.variant);
  const seen = new Set<string>();
  for (const row of variants) {
    const key = row.values.code + ":" + (row.values.rowKey || variantKey(row.values.code, row.values.group, row.values.name));
    if (seen.has(key)) throw new Error(`Variante duplicada en la fila ${row.index + 1}. Conserva una sola fila por opción.`);
    seen.add(key);
  }
  return result;
}
export function remoteProduct(wire: WireRow | undefined, variants: WireRow[], local: Row, base?: Row, version = 2): Row {
  const row = Object.fromEntries(keys.map(k => [k, wire?.values[k] ?? (base ?? local)[k]])) as Row;
  row.categoryId = local.categoryId;
  if (!base) for (const key of keys) if (!row[key]) row[key] = local[key];
  row.available = availabilityForStatus(row.status, row.available);
  if (row.status === "deleted" || version === 1) return row;
  const groups = parseGroups((base ?? local).variants);
  for (const wire of variants) {
    const v = wire.values;
    const found = groups.flatMap(g => g.choices.map(c => ({ g, c }))).find(({ g, c }) => v.rowKey
      ? variantKey(local.code, g.name, c.name) === v.rowKey : g.name === v.group && c.name === v.name);
    if (v.status === "deleted") {
      if (found) found.g.choices = found.g.choices.filter(c => c !== found.c);
      continue;
    }
    const groupName = v.group || found?.g.name;
    const choiceName = v.name || found?.c.name;
    if (!groupName || !choiceName) throw new Error(`Fila ${wire.index + 1}: completa el nombre y grupo de la variante.`);
    let group = groups.find(g => g.name === groupName);
    if (!group) { group = { name: groupName, min: 0, max: 1, choices: [] }; groups.push(group); }
    if (v.min) group.min = Number(v.min);
    if (v.max) group.max = Number(v.max);
    const choice = { name: choiceName, cents: v.price ? decimalCents(v.price) : found?.c.cents ?? 0 };
    if (found && group === found.g) group.choices[group.choices.indexOf(found.c)] = choice;
    else { if (found) found.g.choices = found.g.choices.filter(c => c !== found.c); group.choices.push(choice); }
  }
  row.variants = groupsText(optionGroups.parse(groups.filter(g => g.choices.length)));
  return row;
}
export function productWire(row: Row) {
  return { ...row, type: "Principal", group: "", min: "", max: "", rowKey: "" };
}
export function variantWires(row: Row) {
  return parseGroups(row.variants).flatMap(g => g.choices.map(c => ({
    ...Object.fromEntries(sheetKeys.map(key => [key, ""])), code: row.code, type: "Variante", name: c.name,
    price: (c.cents / 100).toFixed(2), subcategory: row.subcategory, status: row.status, available: availabilityForStatus(row.status, row.available), group: g.name, min: String(g.min), max: String(g.max), rowKey: variantKey(row.code, g.name, c.name),
  })));
}
