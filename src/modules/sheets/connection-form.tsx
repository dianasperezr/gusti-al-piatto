"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ActionForm } from "@/modules/admin/action-form";
import { connectSheets, inspectSheets, saveBinding } from "./actions";
import { columnName, defaultColumns, sheetFields as fields, sheetKeys as keys, type Binding } from "./model";

export function ConnectionForm({ spreadsheet = "", connected = false }: { spreadsheet?: string; connected?: boolean }) {
  const { register, setValue } = useForm({ defaultValues: { spreadsheet, credentials: "" } });
  const [fileError, setFileError] = useState("");
  return <ActionForm action={connectSheets} label={connected ? "Verificar y guardar conexión" : "Conectar Google Sheets"}>
    <label>Enlace o ID del archivo<input {...register("spreadsheet")} required placeholder="https://docs.google.com/spreadsheets/d/…" /></label>
    <label>Archivo JSON de la cuenta de servicio<input type="file" accept=".json,application/json" onChange={async event => {
      setFileError(""); const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 20000) { setFileError("El archivo supera 20 KB."); return; }
      try { setValue("credentials", await file.text()); } catch { setFileError("No se pudo leer el archivo."); }
    }} /></label>
    <input type="hidden" {...register("credentials")} />
    <small>{connected ? "Deja el archivo vacío para conservar la clave guardada." : "La clave se cifra en el servidor y no vuelve a mostrarse."}</small>
    {fileError && <p role="alert">{fileError}</p>}
  </ActionForm>;
}
export function BindingForm({ categories, bindings }: { categories: { id: string; name: string }[]; bindings: Binding[] }) {
  const [sheets, setSheets] = useState<{ id: number; title: string; rows: string[][] }[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [header, setHeader] = useState(1);
  const [columns, setColumns] = useState(defaultColumns);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sheet = sheets.find(s => String(s.id) === selected);
  const binding = bindings.find(b => String(b.sheetId) === selected);
  return <>
    <button className="button" disabled={busy} onClick={async () => {
      setBusy(true); try { const result = await inspectSheets(); setSheets(result.sheets ?? []); setMessage(result.error ?? "Selecciona una pestaña para revisar sus columnas."); } finally { setBusy(false); }
    }}>{busy ? "Leyendo pestañas…" : "Consultar pestañas del archivo"}</button>
    <p role="status">{message}</p>
    {!!sheets.length && <label>Pestaña<select value={selected} onChange={event => {
      setSelected(event.target.value); const b = bindings.find(b => String(b.sheetId) === event.target.value); setHeader(b?.headerRow ?? 1); setColumns(b?.columns ?? defaultColumns);
    }}><option value="">Seleccionar…</option>{sheets.filter(s => s.title.trim().toLowerCase() !== "plantilla").map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
    {sheet && <ActionForm key={selected} action={saveBinding} label="Guardar vinculación">
      <input type="hidden" name="sheetId" value={selected} />
      <label>Categoría de Gusti<select name="categoryId" defaultValue={binding?.categoryId ?? ""}>
        <option value="">Crear categoría como borrador con el nombre de la pestaña</option>
        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Fila de encabezados<input type="number" name="headerRow" min={1} max={100} value={header} onChange={e => setHeader(Number(e.target.value))} /></label>
      <p className="muted">Usa primero Escanear estructura para reconocer encabezados por nombre. Plantilla es una referencia reservada. El formato nuevo comienza con Identificador, Tipo, Nombre, Descripción corta y Descripción completa; las variantes tienen filas propias.</p>
      <div className="field-grid">{keys.map(key => <label key={key}>{fields[key]}<select value={columns[key]} onChange={e => setColumns({ ...columns, [key]: Number(e.target.value) })}>
        {Array.from({ length: 52 }, (_, i) => <option key={i} value={i}>{columnName(i)}{sheet.rows[header - 1]?.[i] ? " · " + sheet.rows[header - 1][i].slice(0, 60) : " · vacía"}</option>)}
      </select></label>)}</div>
      <input type="hidden" name="columns" value={JSON.stringify(columns)} />
      {binding && <label className="check"><input type="checkbox" name="unlink" value="yes" /> Desvincular esta pestaña (conservar sus datos)</label>}
    </ActionForm>}
  </>;
}
