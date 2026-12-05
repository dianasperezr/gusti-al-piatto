import "server-only";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { db } from "@/lib/db";
import { SheetsApi } from "./google";
import { toRow, validateRow, sameRow, sheetTitle, deliver, withSheetsLock, type Pending } from "./sync";
import { asJson, uncategorized, buildScan, applyScan, inspectWorkbook, checkTemplate, type Structure } from "./scan";
import { assertStructure, normalize, type Grid } from "./layout";
import { bindingsSchema, fields, keys, formatCode, mergeRow, type Row, type Snapshot } from "./model";
import { parseWireRows, remoteProduct, productWire, variantWires, variantKey, type WireRow } from "./rows";
import { parseOptions } from "@/modules/admin/config";
import { decimalCents, parseGroups } from "@/modules/products/options";
import { statusFlags, productStatus } from "@/modules/admin/product-status";
import { deleteCatalogEntries } from "@/modules/admin/catalog-mutations";
import { nextSync, syncIsDue } from "./schedule";
import { autoAdaptStructure } from "./auto-structure";
import { availabilityForStatus } from "./status";

export type SyncResult = { message: string; ran: boolean; changed: boolean };
const skipped = (): SyncResult => ({ message: "Sincronización pausada o todavía no programada.", ran: false, changed: false });
export async function syncSheets(force = false): Promise<SyncResult> {
  if (!force) {
    const schedule = await db().sheetsConnection.findUnique({ where: { id: "main" }, select: { enabled: true, nextRunAt: true } });
    if (!syncIsDue(schedule)) return skipped();
  }
  return withSheetsLock(async () => {
    let config = await db().sheetsConnection.findUnique({ where: { id: "main" } });
    if (!config || !force && !syncIsDue(config)) return skipped();
    // Claim before I/O, including failures. The same deadline is rechecked under the lock.
    const interval = config.intervalMinutes ?? 1;
    await db().sheetsConnection.update({ where: { id: "main" }, data: { lastAttempt: new Date(), nextRunAt: config.enabled ? nextSync(interval) : null } });
    try {
      const api = new SheetsApi(config.spreadsheet, config.credentials);
      const recoveredDelivery = Object.keys(config.pending as object).length > 0;
      if (recoveredDelivery) {
        await deliver(api, config.pending as unknown as Pending);
        config = (await db().sheetsConnection.findUnique({ where: { id: "main" } }))!;
      }
      if (!(config.structure as { version?: number })?.version) {
        const scan = await buildScan(config, api);
        await applyScan(config, api, scan);
        config = (await db().sheetsConnection.findUnique({ where: { id: "main" } }))!;
      }
      const storedStructure = config.structure as unknown as Structure;
      const observed = await inspectWorkbook(api, [storedStructure.template.sheetId, ...bindingsSchema.parse(config.bindings).map(b => b.sheetId)]);
      const adapted = await autoAdaptStructure(config, api, observed);
      config = adapted.config;
      const structure = config.structure as unknown as Structure;
      const bindings = bindingsSchema.parse(config.bindings);
      let { metadata, grids: allGrids } = adapted.observed;
      checkTemplate(structure, allGrids);
      for (const binding of bindings) {
        const grid = allGrids.find(g => g.sheetId === binding.sheetId);
        if (!grid) throw new Error("Una pestaña vinculada desapareció. Pulsa «Escanear estructura» para revisar las vinculaciones.");
        assertStructure(binding, grid);
      }
      const allRecords = await db().content.findMany({ where: { kind: { in: ["CATEGORY", "PRODUCT"] } }, select: { id: true, kind: true, name: true, categoryId: true, archivedAt: true }, orderBy: { position: "asc" } });
      const reservedCategories = allRecords.filter(r => r.kind === "CATEGORY" && normalize(r.name) === "plantilla").map(r => r.id);
      if (allRecords.some(r => r.kind === "PRODUCT" && r.categoryId && reservedCategories.includes(r.categoryId))) throw new Error("La categoría Plantilla está reservada como referencia. Cambia su nombre en Gusti o mueve sus platillos a una categoría antes de sincronizar.");
      const categories = allRecords.filter(r => r.kind === "CATEGORY" && !r.categoryId && !r.archivedAt && normalize(r.name) !== "plantilla").map(r => ({ id: r.id, name: r.name }));
      if (allRecords.some(r => r.kind === "PRODUCT" && !r.categoryId)) categories.push({ id: uncategorized, name: "Sin categoría" });
      let createdSheets = false;
      for (const category of categories) {
        if (bindings.some(b => b.categoryId === category.id)) continue;
        const title = sheetTitle(category.name);
        if (!title || metadata.sheets.some(s => s.properties.title === title)) throw new Error(`La pestaña «${title}» existe sin vinculación. Pulsa «Escanear estructura» para enlazarla sin sobrescribirla.`);
        const result = await api.request<{ replies: { duplicateSheet: { properties: { sheetId: number } } }[] }>(":batchUpdate", { requests: [{ duplicateSheet: { sourceSheetId: structure.template.sheetId, newSheetName: title } }] });
        const sheetId = result.replies[0].duplicateSheet.properties.sheetId;
        // Only template header/format is inherited as data. Never import template example dishes.
        await api.request(":batchUpdate", { requests: [{ updateCells: { range: { sheetId, startRowIndex: structure.template.headerRow }, fields: "userEnteredValue" } }] });
        bindings.push({ ...structure.template, sheetId, categoryId: category.id, version: 2 });
        await db().sheetsConnection.update({ where: { id: "main" }, data: { bindings: asJson(bindings) } });
        metadata = await api.metadata();
        createdSheets = true;
      }
      if (createdSheets) ({ metadata, grids: allGrids } = await inspectWorkbook(api, [structure.template.sheetId, ...bindings.map(b => b.sheetId)]));
      checkTemplate(structure, allGrids);
      for (const binding of bindings) {
        const current = allGrids.find(g => g.sheetId === binding.sheetId);
        if (!current) throw new Error("Una pestaña desapareció durante la sincronización. Escanea de nuevo la estructura.");
        assertStructure(binding, current);
      }
      const grids = bindings.map(b => allGrids.find(g => g.sheetId === b.sheetId)!);
      const wires = new Map(grids.map(g => [g.sheetId, parseWireRows(g.cells, bindings.find(b => b.sheetId === g.sheetId)!)]));
      const codeLocations = new Map<string, number>();
      for (const [sheetId, rows] of wires) for (const row of rows.filter(r => !r.variant && r.values.code)) {
        if (codeLocations.has(row.values.code)) throw new Error(`Identificador principal duplicado: ${row.values.code}. Las variantes pueden repetirlo, los platillos principales no.`);
        codeLocations.set(row.values.code, sheetId);
      }
      const after: Grid[] = structuredClone(grids), patches: Pending["patches"] = [];
      const clearedRows: NonNullable<Pending["clearedRows"]> = [];
      const set = (sheetId: number, row: number, col: number, value: string) => {
        const grid = after.find(g => g.sheetId === sheetId)!;
        while (grid.cells.length <= row) grid.cells.push([]);
        while (grid.cells[row].length <= col) grid.cells[row].push("");
        if (grid.cells[row][col] !== value) { patches.push({ sheetId, row, col, value }); grid.cells[row][col] = value; }
      };
      const baseline = config.baseline as unknown as Snapshot;
      let exported = 0, imported = 0, deleted = 0, catalogChanged = false;
      await db().$transaction(async tx => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(672555)::text`;
        const records = await tx.content.findMany({ where: { kind: { in: ["PRODUCT", "CATEGORY"] } }, orderBy: [{ position: "asc" }, { id: "asc" }] });
        const currency = await tx.content.findUnique({ where: { id: "currency" } });
        if (currency && parseOptions("CURRENCY", currency.options).base !== "MXN") throw new Error("Guarda Monedas y precios con MXN como base antes de conectar Sheets.");
        const next = { ...baseline }, handled = new Set<string>();
        for (const binding of bindings) {
          const grid = grids.find(g => g.sheetId === binding.sheetId)!;
          const categoryId = binding.categoryId === uncategorized ? null : binding.categoryId;
          const category = records.find(r => r.id === categoryId && r.kind === "CATEGORY" && !r.categoryId);
          if (categoryId && !category) throw new Error(`La categoría de «${grid.title}» ya no existe. Escanea para desvincularla sin borrar la pestaña.`);
          if (category) {
            const local = toRow(category), base = baseline[category.id];
            const remote = { ...local, name: grid.title };
            const { merged, conflicts } = mergeRow(base, local, remote);
            if (conflicts.length && base) throw new Error(`Conflicto en el nombre de categoría «${category.name}». Iguala el nombre en Gusti y en la pestaña.`);
            // On first adoption, preserve the database name. Thereafter titles are bidirectional.
            const name = base ? merged.name : local.name;
            if (name !== category.name) { await tx.content.update({ where: { id: category.id }, data: { name } }); catalogChanged = true; }
            after.find(g => g.sheetId === binding.sheetId)!.title = sheetTitle(name);
            next[category.id] = { ...local, name };
          }
          const sheetRows = wires.get(binding.sheetId)!;
          const principal = sheetRows.filter(r => !r.variant);
          let tail = Math.max(binding.headerRow, grid.cells.length);
          const write = (index: number, values: Record<string, string>) => {
            for (const [key, col] of Object.entries(binding.columns)) if (key in values) set(binding.sheetId, index, col, values[key]);
          };
          const clear = (index: number) => write(index, Object.fromEntries(Object.keys(binding.columns).map(k => [k, ""])));
          const clearDeleted = (index: number) => {
            if (index < binding.headerRow) return;
            if (!clearedRows.some(r => r.sheetId === binding.sheetId && r.row === index)) clearedRows.push({ sheetId: binding.sheetId, row: index });
            const cells = after.find(g => g.sheetId === binding.sheetId)!.cells[index] ?? [];
            for (let col = 0; col < cells.length; col++) set(binding.sheetId, index, col, "");
          };
          const append = () => { if (tail >= 1500) throw new Error(`«${grid.title}» supera 1500 filas. Reduce filas ajenas al catálogo antes de sincronizar.`); return tail++; };
          const project = (row: Row, location?: WireRow) => {
            write(location?.index ?? append(), productWire(row));
            const existing = sheetRows.filter(r => r.variant && r.values.code === row.code);
            const used = new Set<number>();
            for (const variant of variantWires(row)) {
              const match = existing.find(r => !used.has(r.index) && (r.values.rowKey === variant.rowKey || r.values.group === variant.group && r.values.name === variant.name));
              const index = match?.index ?? append(); used.add(index); write(index, variant);
            }
            existing.filter(r => !used.has(r.index)).forEach(r => clearDeleted(r.index));
            exported++;
          };
          const targets = [...principal];
          // If only a variant remains, restore the principal row instead of creating another dish.
          for (const code of new Set(sheetRows.filter(r => r.variant).map(r => r.values.code))) {
            if (!principal.some(r => r.values.code === code)) targets.push({ index: -1, values: { code }, variant: false });
          }
          for (const wire of targets) {
            const code = wire.values.code;
            let entry = code ? records.find(r => r.kind === "PRODUCT" && r.sheetCode === Number(code)) : undefined;
            if (!entry && !code && wire.values.name) {
              const matches = records.filter(r => r.kind === "PRODUCT" && r.categoryId === categoryId && normalize(r.name) === normalize(wire.values.name));
              if (matches.length > 1) throw new Error(`«${wire.values.name}» coincide con varios platillos. Escribe su identificador para enlazar la fila ${wire.index + 1}.`);
              entry = matches[0];
              if (entry && codeLocations.has(formatCode(entry.sheetCode!))) throw new Error(`El platillo ${formatCode(entry.sheetCode!)} aparece también en otra fila. Conserva un solo principal.`);
            }
            if (entry && handled.has(entry.id)) throw new Error(`El platillo ${entry.sheetCode} está vinculado dos veces.`);
            const related = sheetRows.filter(r => r.variant && r.values.code === (code || formatCode(entry?.sheetCode ?? 0)));
            const base = entry ? baseline[entry.id] : undefined;
            const empty = Object.fromEntries(keys.map(k => [k, ""])) as Row;
            const local = entry ? toRow(entry, records.find(r => r.id === entry!.subcategoryId)?.name) : { ...empty, code: code ?? "", name: wire.values.name ?? "", price: "0.00", status: "draft", available: "Sí", categoryId: categoryId ?? "" };
            const remote = remoteProduct(wire.index < 0 ? undefined : wire, related, local, base, binding.version);
            remote.categoryId = categoryId ?? "";
            if (entry && entry.categoryId !== categoryId) {
              if (base?.categoryId === (categoryId ?? "")) {
                if (!sameRow(remote, base)) throw new Error(`El platillo ${code} cambió de categoría y también cambió en Sheets. Revisa ambas versiones.`);
                if (wire.index >= 0) clear(wire.index); related.forEach(r => clear(r.index)); continue;
              }
              if (base?.categoryId !== (entry.categoryId ?? "")) throw new Error(`Conflicto de categoría para ${code}. Revisa dónde debe estar el platillo.`);
            }
            if (!entry && code) {
              const reserved = await tx.$queryRaw<{ contentId: string }[]>`SELECT "contentId" FROM "CatalogCode" WHERE code=${Number(code)}`;
              if (reserved.length) {
                const original = baseline[reserved[0].contentId];
                if (remote.status !== "deleted") {
                  if (!original) throw new Error(`El identificador ${code} está retirado. Retira esa fila o asigna otro código.`);
                  const deletedRemote = remoteProduct(wire, related, original, original, binding.version);
                  if (!sameRow(deletedRemote, { ...original, available: availabilityForStatus(original.status, original.available) })) throw new Error(`El platillo ${code} fue eliminado en Gusti y cambió en Sheets. Revisa ambas versiones.`);
                }
                clearDeleted(wire.index); related.forEach(r => clearDeleted(r.index)); continue;
              }
            }
            // Deletion is an explicit command: only identification is required.
            // Preserve concurrent local edits and enforce catalog dependencies.
            if (remote.status === "deleted") {
              if (entry && base && !sameRow(local, base)) throw new Error(`El platillo ${local.code} cambió en Gusti antes de eliminarlo desde Sheets. Revisa ambas versiones antes de eliminar.`);
              if (entry) {
                await deleteCatalogEntries(tx, [entry.id]); handled.add(entry.id); catalogChanged = true; deleted++;
                await tx.audit.create({ data: { action: "Google Sheets: eliminar platillo", target: local.code + " / " + local.name } });
              }
              clearDeleted(wire.index); related.forEach(r => clearDeleted(r.index)); continue;
            }
            const { merged, conflicts } = entry ? mergeRow(base, local, remote) : { merged: remote, conflicts: [] };
            merged.categoryId = categoryId ?? "";
            merged.available = availabilityForStatus(merged.status, merged.available);
            if (conflicts.length) throw new Error(`Conflicto en ${local.code} «${local.name}»: ${conflicts.map(k => fields[k]).join(", ")}. Iguala los valores en ambos lados y reintenta.`);
            validateRow(merged);
            let subcategoryId: string | null = null;
            if (merged.subcategory) {
              if (!categoryId) throw new Error("Mueve el platillo a una categoría antes de asignarle una subcategoría.");
              const matches = records.filter(r => r.kind === "CATEGORY" && r.categoryId === categoryId && r.name === merged.subcategory && !r.archivedAt);
              if (matches.length > 1) throw new Error(`Subcategoría ambigua: ${merged.subcategory}.`);
              let sub = matches[0];
              if (!sub) { sub = await tx.content.create({ data: { kind: "CATEGORY", name: merged.subcategory, categoryId, options: {}, published: false } }); records.push(sub); }
              subcategoryId = sub.id;
            }
            if (!entry || !sameRow(local, merged)) {
              const isNew = !entry;
              const previous = entry ? parseOptions("PRODUCT", entry.options) : null;
              const groups = parseGroups(merged.variants).map(g => ({ ...g, choices: g.choices.map(c => {
                const renamed = related.find(r => r.values.group === g.name && r.values.name === c.name && r.values.rowKey);
                const oldChoice = renamed ? previous?.groups.flatMap(p => p.choices.map(choice => ({ group: p.name, choice }))).find(p => variantKey(local.code, p.group, p.choice.name) === renamed.values.rowKey)?.choice : undefined;
                const mediaId = oldChoice?.mediaId ?? previous?.groups.find(p => p.name === g.name)?.choices.find(p => p.name === c.name)?.mediaId;
                return { ...c, ...(mediaId ? { mediaId } : {}) };
              }) }));
              const options = parseOptions("PRODUCT", { ...previous, details: merged.details, ingredients: merged.ingredients.split(",").map(s => s.trim()).filter(Boolean), groups, available: merged.available === "Sí" });
              const data = { name: merged.name, description: merged.description, priceCents: decimalCents(merged.price), categoryId, subcategoryId, options, archivedAt: merged.status === "archived" ? entry?.archivedAt ?? new Date() : null, ...statusFlags(merged.status === "archived" ? "inactive" : productStatus.parse(merged.status)) };
              entry = entry ? await tx.content.update({ where: { id: entry.id }, data }) : await tx.content.create({ data: { ...data, kind: "PRODUCT", sheetCode: merged.code ? Number(merged.code) : null, slug: "platillo-" + randomUUID() } });
              if (isNew) records.push(entry);
              merged.code = formatCode(entry.sheetCode!); merged.price = (entry.priceCents! / 100).toFixed(2); imported++;
              await tx.audit.create({ data: { action: "Google Sheets: importar platillo", target: merged.code + " / " + merged.name } });
            }
            handled.add(entry!.id); next[entry!.id] = merged; project(merged, wire.index >= 0 ? wire : undefined);
          }
          for (const entry of records.filter(r => r.kind === "PRODUCT" && r.categoryId === categoryId && !handled.has(r.id))) {
            const code = formatCode(entry.sheetCode!);
            if (codeLocations.has(code) && baseline[entry.id]?.categoryId === (entry.categoryId ?? "")) continue;
            const row = toRow(entry, records.find(r => r.id === entry.subcategoryId)?.name);
            row.available = availabilityForStatus(row.status, row.available);
            if (row.available === "No" && parseOptions("PRODUCT", entry.options).available) {
              await tx.content.update({ where: { id: entry.id }, data: { options: { ...parseOptions("PRODUCT", entry.options), available: false } } });
              catalogChanged = true;
              await tx.audit.create({ data: { action: "Google Sheets: deshabilitar pedido de platillo inactivo", target: row.code + " / " + row.name } });
            }
            project(row); next[entry.id] = row; handled.add(entry.id);
          }
        }
        const titles = after.map(g => g.title);
        if (new Set(titles).size !== titles.length) throw new Error("Dos categorías producirían el mismo nombre de pestaña.");
        const writes = patches.length > 0 || clearedRows.length > 0 || after.some((g, i) => g.title !== grids[i].title);
        if (writes || !isDeepStrictEqual(next, baseline)) await tx.sheetsConnection.update({ where: { id: "main" }, data: { baseline: asJson(next), pending: writes ? asJson({ before: grids, after, patches, clearedRows, previousBaseline: baseline }) : {}, message: writes ? "Entregando cambios a Google Sheets…" : "Sin cambios pendientes." } });
      }, { timeout: 60000 });
      // Grow sheets only after all imports have validated; cell writes remain a single atomic batch.
      const resize = after.flatMap(grid => {
        const props = metadata.sheets.find(s => s.properties.sheetId === grid.sheetId)!.properties;
        return grid.cells.length > props.gridProperties.rowCount ? [{ appendDimension: { sheetId: grid.sheetId, dimension: "ROWS", length: grid.cells.length - props.gridProperties.rowCount } }] : [];
      });
      if (resize.length) await api.request(":batchUpdate", { requests: resize });
      if (patches.length || clearedRows.length || after.some((g, i) => g.title !== grids[i].title)) await deliver(api, { before: grids, after, patches, clearedRows, previousBaseline: baseline });
      const message = `Sincronización completada: ${exported} platillos revisados, ${imported} importados, ${deleted} eliminados; variantes y campos faltantes actualizados.`;
      await db().sheetsConnection.update({ where: { id: "main" }, data: { message, lastRun: new Date(), nextRunAt: config.enabled ? nextSync(interval) : null } });
      return { message, ran: true, changed: recoveredDelivery || catalogChanged || imported > 0 };
    } catch (error) {
      const message = error instanceof z.ZodError ? "Hay datos inválidos en una fila. Revisa nombres, precios, estados y límites de variantes; no se aplicó la importación." : error instanceof Error ? error.message : "No se pudo sincronizar.";
      await db().sheetsConnection.update({ where: { id: "main" }, data: { message: message.slice(0, 1000) } });
      throw new Error(message);
    }
  });
}
