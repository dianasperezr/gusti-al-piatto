"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { MediaPicker, type MediaOption } from "@/modules/media/picker";
import { AnnouncementPopup } from "./popup";
import { announcementOptions } from "./rules";
import { ProgrammingFields } from "@/modules/hours/programming-fields";

type Entry = { id: string; name: string; description: string; mediaId: string | null; published: boolean; active: boolean; options: unknown };

export function AnnouncementFields({ record, media, timezone }: { record?: Entry | null; media: MediaOption[]; timezone: string }) {
  const options = announcementOptions.parse(record?.options ?? {});
  const form = useForm({ defaultValues: { name: record?.name ?? "", description: record?.description ?? "",
    published: record ? record.published && record.active : false, priority: options.priority } });
  const [selected, setSelected] = useState(media.find(asset => asset.id === record?.mediaId));
  const [preview, setPreview] = useState(false);
  return <>
    <label>Nombre del aviso<input {...form.register("name")} required maxLength={120} placeholder="Ej. Promoción de fin de semana" /></label>
    <label className="check"><input type="checkbox" {...form.register("published")} />Activar aviso durante su programación</label>
    <input type="hidden" name="manageStatus" value="1" /><input type="hidden" name="active" value="on" />
    <MediaPicker label="Imagen o video del aviso" name="mediaId" initial={media} selected={record?.mediaId ? [record.mediaId] : []}
      onChange={(_, assets) => setSelected(assets[0])} />
    <p className="muted">Recomendado: formato vertical 9:16. Se mostrará completo, sin recorte. Los videos inician sin sonido; el visitante puede activarlo.</p>
    {selected && <button type="button" className="button" onClick={() => setPreview(true)}>Vista previa del pop-up</button>}
    <label>Descripción (opcional)<textarea {...form.register("description")} rows={3} maxLength={2000} /></label>
    <ProgrammingFields initial={options} timezone={timezone} />
    <label>Prioridad<input {...form.register("priority")} type="number" min="0" max="999" required /></label>
    <p className="muted">Cuando coinciden varios avisos aparece el de mayor prioridad. En un empate se respeta el orden del listado. Se muestra uno por carga de página.</p>
    {preview && selected && <AnnouncementPopup onDismiss={() => setPreview(false)} announcement={{ id: record?.id ?? "preview",
      name: form.getValues("name") || "Vista previa del aviso", description: form.getValues("description"),
      media: { src: "/media/" + selected.id, video: selected.mime.startsWith("video/"), poster: selected.hasThumbnail ? "/media/" + selected.id + "?thumbnail=1" : undefined } }} />}
  </>;
}
