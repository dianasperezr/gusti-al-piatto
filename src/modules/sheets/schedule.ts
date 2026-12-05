import { z } from "zod";

export const syncIntervals = [
  [1440, "Cada día"], [720, "Cada 12 horas"], [360, "Cada 6 horas"],
  [60, "Cada 1 hora"], [30, "Cada 30 minutos"], [15, "Cada 15 minutos"], [1, "Cada minuto"],
] as const;
export const intervalSchema = z.coerce.number().int().refine(value => syncIntervals.some(([minutes]) => minutes === value), "Selecciona un intervalo permitido.");
export type ScheduleState = { enabled: boolean; nextRunAt?: Date | string | null };
export function syncIsDue(state: ScheduleState | null, now = new Date()) {
  return !!state?.enabled && (!state.nextRunAt || new Date(state.nextRunAt).getTime() <= now.getTime());
}
export function nextSync(minutes: number, now = new Date()) {
  return new Date(now.getTime() + intervalSchema.parse(minutes) * 60_000);
}
