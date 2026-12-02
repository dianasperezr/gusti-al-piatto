import { z } from "zod";
import { inWindow, localDateTimeAt, timing } from "../hours/rules.ts";
import type { PublicMedia } from "../catalog/pricing.ts";

export const announcementOptions = z.object({
  ...timing,
  priority: z.coerce.number<string | number>().int().min(0).max(999).default(0),
}).refine(value => !value.starts || !value.ends || value.starts < value.ends,
  "El fin del aviso debe ser posterior al inicio.")
  .refine(value => Boolean(value.opens) === Boolean(value.closes), "Completa ambas horas del aviso o deja ambas vacías.");

export type Announcement = { id: string; name: string; description: string; media: PublicMedia };
type Candidate = { id: string; name: string; description: string; options: unknown; position: number;
  published: boolean; active: boolean; archivedAt: Date | null; media: PublicMedia | null };

export function selectAnnouncement(records: Candidate[], date: Date, timezone: string): Announcement | null {
  const now = localDateTimeAt(date, timezone);
  const eligible = records.flatMap(record => {
    if (!record.published || !record.active || record.archivedAt || !record.media) return [];
    const options = announcementOptions.safeParse(record.options);
    return options.success && inWindow(now, options.data) ? [{ record, priority: options.data.priority }] : [];
  }).sort((a, b) => b.priority - a.priority || a.record.position - b.record.position || a.record.id.localeCompare(b.record.id));
  const record = eligible[0]?.record;
  return record?.media ? { id: record.id, name: record.name, description: record.description, media: record.media } : null;
}
