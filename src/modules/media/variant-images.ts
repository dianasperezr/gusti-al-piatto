import "server-only";
import type { Prisma } from "@/generated/prisma/client";

export async function variantImageInUse(tx: Pick<Prisma.TransactionClient, "$queryRaw">, id: string, publicOnly = false) {
  const records = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Content"
    WHERE kind = 'PRODUCT'
      AND (NOT ${publicOnly} OR (published AND active AND "archivedAt" IS NULL))
      AND jsonb_path_exists(options, '$.groups[*].choices[*] ? (@.mediaId == $id)', jsonb_build_object('id', ${id}::text))
    LIMIT 1`;
  return records.length > 0;
}
