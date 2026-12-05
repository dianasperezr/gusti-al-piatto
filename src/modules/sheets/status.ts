import { z } from "zod";

const aliases: Record<string, string> = {
  activo: "active", borrador: "draft", inactivo: "inactive", desactivado: "inactive",
  archivado: "archived", eliminar: "deleted", eliminado: "deleted",
};
export const sheetStatus = z.string().trim().toLowerCase()
  .transform(value => Object.hasOwn(aliases, value) ? aliases[value] : value)
  .pipe(z.enum(["active", "draft", "inactive", "archived", "deleted"]));

export function availabilityForStatus(status: string, available: string) {
  if (status === "inactive" || status === "archived") return "No";
  const value = available.trim().toLowerCase();
  return value === "si" || value === "sí" ? "Sí" : value === "no" ? "No" : available;
}
