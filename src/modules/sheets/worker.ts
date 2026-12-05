import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { syncIsDue } from "./schedule";
export function startSheetsWorker() {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.SHEETS_WORKER_ENABLED === "false") return;
  process.env.GUSTI_INTERNAL_SYNC_TOKEN ||= randomBytes(32).toString("hex");
  const state = globalThis as typeof globalThis & { sheetsTimer?: ReturnType<typeof setTimeout> };
  if (state.sheetsTimer) return;
  const scheduleTick = (delay: number) => {
    state.sheetsTimer = setTimeout(tick, delay);
    state.sheetsTimer.unref();
  };
  const tick = async () => {
    let delay = 60000;
    try {
      // One small indexed read per minute; no Google or catalog work until due.
      const schedule = await db().sheetsConnection.findUnique({ where: { id: "main" }, select: { enabled: true, nextRunAt: true } });
      if (!syncIsDue(schedule)) {
        if (schedule?.enabled && schedule.nextRunAt) delay = Math.max(1000, Math.min(60000, schedule.nextRunAt.getTime() - Date.now()));
        return;
      }
      await fetch(`http://127.0.0.1:${process.env.PORT || "3000"}/api/internal/sheets`, { method: "POST", headers: { authorization: `Bearer ${process.env.GUSTI_INTERNAL_SYNC_TOKEN}` }, signal: AbortSignal.timeout(180000) });
    } catch { /* Status and pending delivery are persisted by the sync service. */ }
    // Start the next delay after the request finishes so a one-minute interval
    // is not skipped merely because the previous request took a few seconds.
    finally { scheduleTick(delay); }
  };
  scheduleTick(60000);
}
