"use client";

import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import "./programming-fields.css";

type Timing = { starts: string; ends: string; days: number[]; opens: string; closes: string };
const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export function ProgrammingFields({ initial, timezone }: { initial: Timing; timezone: string }) {
  const [enabled, setEnabled] = useState(Boolean(initial.starts || initial.ends || initial.days.length || initial.opens || initial.closes));
  const form = useForm({ defaultValues: initial });
  const id = useId();
  return <fieldset className="programming-fields"><legend>Fechas, días y horarios</legend>
    <label className="check"><input type="checkbox" checked={enabled} aria-controls={id} onChange={event => setEnabled(event.target.checked)} />Activar programación</label>
    <p className="muted">{enabled ? `Hora del restaurante: ${timezone}. Puedes combinar fechas, días y horas.` : "Sin programación se aplica todos los días, mientras el registro esté activado."}</p>
    {!enabled && ["starts", "ends", "opens", "closes"].map(name => <input key={name} type="hidden" name={name} value="" />)}
    <fieldset id={id} disabled={!enabled} hidden={!enabled} className="programming-controls">
      <div className="field-grid"><label>Fecha y hora de inicio<input type="datetime-local" {...form.register("starts")} /></label>
        <label>Fecha y hora de fin<input type="datetime-local" {...form.register("ends")} /></label></div>
      <small>Deja las fechas vacías para repetir cada semana. La fecha de fin deja de aplicar a esa hora.</small>
      <p>Días de la semana</p>
      <div className="programming-days">{days.map((day, index) => <label className="check" key={day}>
        <input type="checkbox" name="days" value={index} defaultChecked={initial.days.includes(index)} />{day}</label>)}</div>
      <small>Sin días seleccionados se aplica todos los días.</small>
      <div className="field-grid"><label>Desde las<input type="time" {...form.register("opens")} /></label>
        <label>Hasta las<input type="time" {...form.register("closes")} /></label></div>
      <small>Sin horas: todo el día. Si la hora final es menor que la inicial, termina al día siguiente.</small>
    </fieldset>
  </fieldset>;
}
