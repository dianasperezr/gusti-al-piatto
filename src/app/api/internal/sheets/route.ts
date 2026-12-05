import { timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { syncSheets } from "@/modules/sheets/sync";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const token = process.env.GUSTI_INTERNAL_SYNC_TOKEN;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (!token || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return new Response(null, { status: 401 });
  try {
    const result = await syncSheets();
    if (result.changed) {
      revalidateTag("public-menu", { expire: 0 });
      revalidatePath("/admin/platillos"); revalidatePath("/admin/categorias");
    }
    if (result.ran) revalidatePath("/admin/google-sheets");
    return Response.json({ ok: true, ran: result.ran });
  } catch { return Response.json({ ok: false }, { status: 503 }); }
}
