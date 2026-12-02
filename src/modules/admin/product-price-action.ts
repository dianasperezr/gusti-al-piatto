"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/modules/auth/session";
import { invalidatePublicMenu } from "@/modules/catalog/menu-cache";
import { convertCatalogCents } from "@/modules/catalog/pricing";
import { cents, decimalCents } from "@/modules/products/options";
import { parseOptions } from "./config";
import type { FormStatus } from "./content-actions";

export async function saveProductPrice(suppliedId: string, amount: string): Promise<FormStatus> {
  const user = await requireUser();
  try {
    const id = z.uuid().parse(suppliedId);
    const requested = decimalCents(z.string().trim().min(1).max(20).parse(amount));
    await db().$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(672555)::text`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(672553)::text`;
      const product = await tx.content.findFirst({ where: { id, kind: "PRODUCT", archivedAt: null },
        select: { name: true, priceCents: true } });
      if (!product) throw new Error("Platillo no disponible.");
      const currency = await tx.content.findUnique({ where: { id: "currency" }, select: { options: true } });
      const money = parseOptions("CURRENCY", currency?.options ?? {});
      const priceCents = product.priceCents != null && convertCatalogCents(product.priceCents, money.base, "MXN", money) === requested
        ? product.priceCents : cents.parse(convertCatalogCents(requested, "MXN", money.base, money));
      await tx.content.update({ where: { id }, data: { priceCents } });
      await tx.audit.create({ data: { userId: user.id, action: "Actualizar precio", target: "Platillos / " + product.name } });
    });
  } catch (error) {
    if (error instanceof z.ZodError) return { error: "Introduce un precio válido, de 0 a 1,000,000 MXN y hasta dos decimales." };
    return { error: "No se pudo guardar el precio. Actualiza la página e inténtalo de nuevo." };
  }
  invalidatePublicMenu();
  revalidatePath("/admin/platillos");
  return { success: "Precio guardado." };
}
