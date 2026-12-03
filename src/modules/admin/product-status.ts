import { z } from "zod";

export const productStatuses = {
  active: { label: "Activo", published: true, active: true },
  draft: { label: "Borrador", published: false, active: true },
  inactive: { label: "Desactivado", published: false, active: false },
} as const;

export type ProductStatus = keyof typeof productStatuses;
export type StatusFlags = { published: boolean; active: boolean };

export const productStatus = z.enum(["active", "draft", "inactive"]);

export function statusFor(flags?: StatusFlags): ProductStatus {
  if (!flags) return "draft";
  return !flags.active ? "inactive" : flags.published ? "active" : "draft";
}

export function statusFlags(status: ProductStatus): StatusFlags {
  const { published, active } = productStatuses[status];
  return { published, active };
}
