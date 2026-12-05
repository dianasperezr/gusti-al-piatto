import { db } from "@/lib/db";
import { requireUser } from "@/modules/auth/session";
import { AdminShell } from "@/modules/admin/shell";
import { ActionForm } from "@/modules/admin/action-form";
import { ConnectionForm, BindingForm } from "@/modules/sheets/connection-form";
import { runSheets, saveSyncSchedule } from "@/modules/sheets/actions";
import { syncIntervals } from "@/modules/sheets/schedule";
import { bindingsSchema } from "@/modules/sheets/model";
import "@/modules/sheets/settings.css";

export default async function SheetsPage() {
  const user = await requireUser(true);
  const [config, categories] = await Promise.all([
    db().sheetsConnection.findUnique({ where: { id: "main" }, select: { spreadsheet: true, title: true, email: true, enabled: true, bindings: true, lastRun: true, message: true, scan: true, intervalMinutes: true, nextRunAt: true } }),
    db().content.findMany({ where: { kind: "CATEGORY", categoryId: null, archivedAt: null }, select: { id: true, name: true }, orderBy: { position: "asc" } }),
  ]);
  const scan = config?.scan as { token?: string; summary?: string[] } | undefined;
  return <AdminShell section="google-sheets" title="Google Sheets" user={user}>
    <div className="admin-single sheets-settings">
      <section className="panel"><h2>1. Conecta tu archivo</h2>
        <p>Administra platillos y categorías desde Gusti y Google Sheets. Usa un archivo nativo de Google Sheets; si tienes Excel en Drive, ábrelo y guárdalo como Google Sheets primero.</p>
        <details><summary>Instrucciones para configurar Google Cloud</summary><ol>
          <li>En <a href="https://console.cloud.google.com/apis/library/sheets.googleapis.com" target="_blank" rel="noreferrer">Google Cloud Console</a>, selecciona tu proyecto y habilita Google Sheets API.</li>
          <li>Ve a IAM y administración → Cuentas de servicio. Crea una cuenta para Gusti; no requiere roles de administrador del proyecto.</li>
          <li>En esa cuenta, abre Claves → Agregar clave → Crear clave nueva → JSON. Descarga el archivo y guárdalo en un lugar privado.</li>
          <li>Abre tu hoja de cálculo y compártela como Editor con el correo <code>client_email</code> del JSON.</li>
          <li>Pega el enlace del archivo y selecciona el JSON abajo. Después vincula las pestañas existentes o pulsa Sincronizar para crear la plantilla desde Gusti.</li>
        </ol><p><a href="https://developers.google.com/identity/protocols/oauth2/service-account" target="_blank" rel="noreferrer">Documentación de cuentas de servicio de Google</a></p></details>
        {!process.env.SHEETS_ENCRYPTION_KEY && <p role="alert" className="form-error">Falta configurar la clave de cifrado SHEETS_ENCRYPTION_KEY en el servidor. Consulta docs/google-sheets.md.</p>}
        <ConnectionForm spreadsheet={config?.spreadsheet} connected={!!config} />
      </section>
      {config && <>
        <section className="panel"><h2>2. Vincula pestañas y columnas</h2>
          <p>La pestaña <strong>Plantilla</strong> es solo la referencia: no se importa como categoría ni se importan sus ejemplos. Las nuevas categorías copian su formato y encabezados. Los campos y platillos faltantes se completan al sincronizar; los que no tienen categoría aparecen en «Sin categoría».</p>
          <ActionForm action={runSheets} label="Escanear estructura"><input type="hidden" name="command" value="scan" /></ActionForm>
          {!!scan?.summary?.length && <div><h3>Resultado del escaneo</h3><ul>{scan.summary.map((line, i) => <li key={i}>{line}</li>)}</ul>
            {scan.token && <ActionForm action={runSheets} label="Aplicar vinculaciones detectadas"><input type="hidden" name="command" value="applyScan" /><input type="hidden" name="token" value={scan.token} /></ActionForm>}
          </div>}
          <p><a href={`https://docs.google.com/spreadsheets/d/${config.spreadsheet}/edit`} target="_blank" rel="noreferrer">{config.title}</a> · {config.email}</p>
          <p>Cada categoría principal usa una pestaña. Las filas se enlazan con el identificador del platillo (001–999). Sin código se busca un nombre único dentro de la categoría; si no existe se crea un platillo. Si hay nombres repetidos, se solicita el identificador. Las columnas ajenas al catálogo se conservan.</p>
          <BindingForm categories={categories} bindings={bindingsSchema.parse(config.bindings)} />
          <p>{bindingsSchema.parse(config.bindings).length} pestañas vinculadas.</p>
        </section>
        <section className="panel"><h2>3. Sincroniza y revisa</h2>
          <p><strong>{config.enabled ? `Automática activada · ${syncIntervals.find(([minutes]) => minutes === config.intervalMinutes)?.[1]}` : "Automática pausada"}</strong></p>
          <ActionForm action={saveSyncSchedule} label="Guardar frecuencia">
            <label>Frecuencia de sincronización<select name="intervalMinutes" defaultValue={config.intervalMinutes}>
              {syncIntervals.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <small>Se ejecuta en segundo plano con el navegador cerrado. Guardar cambios en un platillo no adelanta esta programación. Sincronizar ahora permite enviarlos inmediatamente.</small>
          </ActionForm>
          {config.enabled && config.nextRunAt && <p>Próxima ejecución: {new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }).format(config.nextRunAt)}.</p>}
          <p>Última entrega: {config.lastRun ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }).format(config.lastRun) : "Todavía ninguna"}.</p>
          <p role="status">{config.message}</p>
          <ActionForm action={runSheets} label="Sincronizar ahora / Reintentar"><input type="hidden" name="command" value="sync" /></ActionForm>
          <ActionForm action={runSheets} label={config.enabled ? "Pausar sincronización" : "Activar sincronización automática"}><input type="hidden" name="command" value={config.enabled ? "pause" : "enable"} /></ActionForm>
          <details><summary>Reglas de edición y resolución de conflictos</summary>
            <ul><li>Precio en MXN con punto decimal. Disponible: Sí o No. Estado admite activo/active, borrador/draft, inactivo/inactive, archivado/archived y eliminar/deleted, sin distinguir mayúsculas. También se admite desactivado.</li>
              <li>Inactivo o inactive establece Disponible en No y deshabilita el pedido en Gusti. Desactivar desde el panel aplica la misma regla. Volver a Activo conserva No hasta que habilites Disponible. Las variantes reflejan el estado y disponibilidad de su platillo principal.</li>
              <li>Orden inicial: A, identificador; B, Principal o Variante; C, nombre; D y E, descripciones corta y completa. Puedes reordenar columnas completas conservando sus encabezados. Cada variante repite el identificador del principal, indica su grupo, mínimo y máximo; su precio es el adicional. Conserva la clave de variante al renombrarla.</li>
              <li>Si reordenas columnas reconocibles en Plantilla, las categorías adoptan el nuevo orden automáticamente moviendo sus columnas completas. Los cambios de orden dentro de una categoría también se reconocen. Solo los campos desconocidos, duplicados o faltantes necesitan revisión manual.</li>
              <li>Subcategoría: su nombre dentro de la categoría. Un nombre nuevo crea una subcategoría como borrador; actívala en Categorías para publicarla.</li>
              <li>Un campo modificado solo en un lado se copia al otro. Si cambia en ambos, se detiene el ciclo y se indica el registro y campo: compara las versiones e iguala el valor elegido en ambos lados.</li>
              <li>Borrar una fila en Sheets no elimina el platillo: se restaura. Escribe eliminar o deleted en Estado del principal para eliminar el platillo de Gusti y vaciar el contenido de su fila y todas sus variantes, incluidas columnas propias. Eliminar desde Gusti produce la misma limpieza en el siguiente ciclo. En una fila Variante, eliminar retira solo esa opción. Se conservan el formato y las filas vecinas; si un paquete o promoción usa el platillo, primero debes retirar esa relación.</li>
              <li>Fotos, horarios y otros campos no vinculados se administran en Gusti. No se aceptan fórmulas en columnas vinculadas. Los códigos retirados no se reutilizan.</li>
            </ul>
          </details>
          <ActionForm action={runSheets} label="Desconectar" confirm="¿Desconectar Google Sheets y eliminar las credenciales guardadas? Se conservarán los platillos y el archivo."><input type="hidden" name="command" value="disconnect" /></ActionForm>
        </section>
      </>}
    </div>
  </AdminShell>;
}
