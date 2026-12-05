"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/modules/auth/session";
import type { FormStatus } from "@/modules/admin/content-actions";
import { credentialsSchema, encryptCredentials, SheetsApi, clearSheetsAuth } from "./google";
import { bindingSchema, bindingsSchema, spreadsheetId } from "./model";
import { syncSheets, withSheetsLock } from "./sync";
import { asJson, buildScan, applyScan, type Scan } from "./scan";
import { normalize, headersOf } from "./layout";
import { intervalSchema, nextSync } from "./schedule";

const errorText = (e: unknown) => e instanceof z.ZodError ? e.issues[0]?.message ?? "Revisa los campos." : e instanceof Error ? e.message : "No se pudo completar la operación.";
const refresh = () => { revalidatePath("/admin/google-sheets"); revalidatePath("/admin/platillos"); revalidatePath("/admin/categorias"); revalidateTag("public-menu", { expire: 0 }); };

export async function connectSheets(_: FormStatus, form: FormData): Promise<FormStatus> {
  const user = await requireUser(true);
  try {
    await withSheetsLock(async () => {
      const previous = await db().sheetsConnection.findUnique({ where: { id: "main" } });
      if (previous && Object.keys(previous.pending as object).length) throw new Error("Reintenta la entrega pendiente antes de cambiar la conexión.");
      const spreadsheet = spreadsheetId(z.string().max(300).parse(form.get("spreadsheet")));
      const raw = z.string().max(20000).parse(form.get("credentials") ?? "");
      let parsed: unknown = null;
      if (raw) { try { parsed = JSON.parse(raw); } catch { throw new Error("El archivo no contiene JSON válido. Descarga una nueva clave desde Google Cloud."); } }
      const credentials = raw ? credentialsSchema.parse(parsed) : null;
      if (!credentials && !previous) throw new Error("Carga el archivo JSON de tu cuenta de servicio.");
      const encrypted = credentials ? encryptCredentials(JSON.stringify(credentials)) : previous!.credentials;
      const api = new SheetsApi(spreadsheet, encrypted);
      const metadata = await api.metadata();
      const data = { spreadsheet, title: metadata.properties.title, email: credentials?.client_email ?? previous!.email, credentials: encrypted, enabled: false, nextRunAt: null };
      await db().sheetsConnection.upsert({ where: { id: "main" }, create: data, update: { ...data, ...(previous?.spreadsheet !== spreadsheet ? { bindings: [], baseline: {}, pending: {}, structure: {}, scan: {} } : {}), message: "Conexión verificada. Escanea la estructura o sincroniza para preparar la plantilla." } });
      await db().audit.create({ data: { userId: user.id, action: "Google Sheets: conectar", target: metadata.properties.title } });
    });
    refresh(); return { success: "Conexión verificada. La sincronización está pausada para que revises las vinculaciones." };
  } catch (e) { return { error: errorText(e) }; }
}
export async function inspectSheets() {
  await requireUser(true);
  try {
    const config = await db().sheetsConnection.findUniqueOrThrow({ where: { id: "main" } });
    const api = new SheetsApi(config.spreadsheet, config.credentials);
    const metadata = await api.metadata();
    const sheets = [];
    const tabs = metadata.sheets.slice(0, 100);
    const grids = await api.readMany(tabs.map(s => s.properties.title));
    for (const [index, sheet] of tabs.entries()) {
      const rows = grids[index];
      sheets.push({ id: sheet.properties.sheetId, title: sheet.properties.title, rows: rows.slice(0, 4) });
    }
    return { sheets };
  } catch (e) { return { error: errorText(e) }; }
}
export async function saveBinding(_: FormStatus, form: FormData): Promise<FormStatus> {
  const user = await requireUser(true);
  try {
    await withSheetsLock(async () => {
      const config = await db().sheetsConnection.findUniqueOrThrow({ where: { id: "main" } });
      if (Object.keys(config.pending as object).length) throw new Error("Completa la entrega pendiente antes de cambiar columnas.");
      const bindings = bindingsSchema.parse(config.bindings);
      const sheetId = z.coerce.number().int().nonnegative().parse(form.get("sheetId"));
      const other = bindings.filter(b => b.sheetId !== sheetId);
      if (form.get("unlink") !== "yes") {
        let categoryId = z.string().parse(form.get("categoryId"));
        const api = new SheetsApi(config.spreadsheet, config.credentials);
        const metadata = await api.metadata();
        const sheet = metadata.sheets.find(s => s.properties.sheetId === sheetId);
        if (!sheet) throw new Error("La pestaña ya no existe.");
        if (normalize(sheet.properties.title) === "plantilla") throw new Error("Plantilla es la hoja de referencia; no se puede vincular como categoría.");
        const headerRow = Number(form.get("headerRow"));
        const cells = await api.values(sheet.properties.title);
        const binding = bindingSchema.parse({ sheetId, categoryId: categoryId || "new", headerRow, columns: JSON.parse(String(form.get("columns"))), version: 2, manual: true, headers: headersOf(cells, headerRow) });
        if (!categoryId) {
          const category = await db().content.create({ data: { kind: "CATEGORY", name: sheet.properties.title.slice(0, 120), options: {}, published: false } });
          categoryId = category.id;
        }
        binding.categoryId = categoryId;
        if (other.some(b => b.categoryId === categoryId)) throw new Error("Esta categoría ya tiene otra pestaña vinculada.");
        await db().content.findFirstOrThrow({ where: { id: categoryId, kind: "CATEGORY", categoryId: null, archivedAt: null } });
        other.push(binding);
      }
      await db().sheetsConnection.update({ where: { id: "main" }, data: { bindings: other, structure: {}, scan: {}, enabled: false, nextRunAt: null, message: "Vinculación guardada. Escanea los campos o sincroniza para completar la estructura." } });
      await db().audit.create({ data: { userId: user.id, action: "Google Sheets: vincular columnas", target: String(sheetId) } });
    });
    refresh(); return { success: "Vinculación guardada; sincronización pausada." };
  } catch (e) { return { error: errorText(e) }; }
}
export async function runSheets(_: FormStatus, form: FormData): Promise<FormStatus> {
  await requireUser(true);
  try {
    const command = z.enum(["sync", "enable", "pause", "disconnect", "scan", "applyScan"]).parse(form.get("command"));
    let message = "Configuración actualizada.";
    if (command === "sync") message = (await syncSheets(true)).message;
    else await withSheetsLock(async () => {
      const config = await db().sheetsConnection.findUniqueOrThrow({ where: { id: "main" } });
      if (command === "scan") {
        const scan = await buildScan(config, new SheetsApi(config.spreadsheet, config.credentials));
        await db().sheetsConnection.update({ where: { id: "main" }, data: { scan: asJson(scan) } });
        message = "Escaneo terminado. Revisa el resumen y aplica las vinculaciones; todavía no se modificaron datos en Google.";
      } else if (command === "applyScan") {
        const scan = config.scan as unknown as Scan;
        if (!scan.token || scan.token !== form.get("token")) throw new Error("Escanea de nuevo para obtener una propuesta vigente.");
        await applyScan(config, new SheetsApi(config.spreadsheet, config.credentials), scan);
        message = "Estructura revisada y vinculaciones actualizadas. Ya puedes sincronizar.";
      } else if (command === "disconnect") {
        if (Object.keys(config.pending as object).length) throw new Error("Hay una entrega pendiente. Reintenta antes de desconectar.");
        await db().sheetsConnection.delete({ where: { id: "main" } });
        clearSheetsAuth();
      } else await db().sheetsConnection.update({ where: { id: "main" }, data: { enabled: command === "enable", nextRunAt: command === "enable" ? new Date() : null } });
    });
    refresh(); return { success: message };
  } catch (e) { refresh(); return { error: errorText(e) }; }
}

export async function saveSyncSchedule(_: FormStatus, form: FormData): Promise<FormStatus> {
  const user = await requireUser(true);
  try {
    const minutes = intervalSchema.parse(form.get("intervalMinutes"));
    await withSheetsLock(async () => {
      const config = await db().sheetsConnection.findUniqueOrThrow({ where: { id: "main" } });
      await db().sheetsConnection.update({ where: { id: "main" }, data: { intervalMinutes: minutes, nextRunAt: config.enabled ? nextSync(minutes) : null } });
      await db().audit.create({ data: { userId: user.id, action: "Google Sheets: programar sincronización", target: `${minutes} minutos` } });
    });
    revalidatePath("/admin/google-sheets");
    return { success: "Frecuencia guardada. La sincronización respetará el intervalo seleccionado." };
  } catch (e) { return { error: errorText(e) }; }
}
