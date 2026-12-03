import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { parseDatabaseUrl } from "@/lib/database-url";

const database = globalThis as typeof globalThis & {
  gustiDb?: PrismaClient;
  gustiDbConstructor?: typeof PrismaClient;
};

export function db() {
  // Next.js preserves globalThis during hot reloads, including clients generated
  // for an older schema. Reuse a connection only with its generated constructor.
  if (!database.gustiDb || process.env.NODE_ENV !== "production" && database.gustiDbConstructor !== PrismaClient) {
    const connectionString = parseDatabaseUrl(process.env.DATABASE_URL ?? "");
    const previous = database.gustiDb;
    database.gustiDb = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 3000 }) });
    database.gustiDbConstructor = PrismaClient;
    if (previous) void previous.$disconnect().catch(() => {
      console.warn("No se pudo cerrar el cliente de base de datos anterior.");
    });
  }

  return database.gustiDb;
}
