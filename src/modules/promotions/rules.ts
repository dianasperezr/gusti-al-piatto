import { z } from "zod";
import { uuidList } from "../products/options.ts";
import { timing } from "../hours/rules.ts";

export const promotion = z.object({
  ...timing,
  method: z.enum(["notice", "percent", "multibuy", "availability", "fixed", "price"]).default("notice"),
  amount: z.coerce.number<string | number>().int().min(0).max(100_000_000).default(0),
  minimum: z.coerce.number<string | number>().int().min(1).max(20).default(1),
  priority: z.coerce.number<string | number>().int().min(0).max(999).default(0),
  targets: uuidList.default([]),
  exclusions: uuidList.default([]),
  hideOutside: z.boolean().default(false),
  stacking: z.boolean().default(false),
  restrictions: z.string().trim().max(600).default(""),
  bannerEyebrow: z.string().trim().max(140).optional(),
}).refine(value => value.method !== "percent" || value.amount > 0 && value.amount <= 100,
"El porcentaje debe estar entre 1 y 100.")
  .refine(value => value.method !== "multibuy" || value.minimum === 2 && value.amount === 1 || value.minimum === 3 && value.amount === 2,
    "Selecciona una promoción 2×1 o 3×2.")
  .refine(value => !value.hideOutside || value.targets.length > 0, "Selecciona los platillos o categorías que se ocultarán fuera de la promoción.")
  .refine(value => value.method !== "availability" || value.hideOutside, "Activa la disponibilidad programada para este tipo de promoción.")
  .refine(value => !value.starts || !value.ends || value.starts < value.ends, "El fin de la promoción debe ser posterior al inicio.")
  .refine(value => Boolean(value.opens) === Boolean(value.closes), "Completa ambas horas o deja ambas vacías.");

export function matchesPromotion(offer: { targets: string[]; exclusions?: string[] }, ids: Array<string | null>) {
  return (!offer.targets.length || offer.targets.some(id => ids.includes(id))) && !offer.exclusions?.some(id => ids.includes(id));
}

export function visibleDuringPromotions(controls: Array<{ id: string; targets: string[]; exclusions?: string[] }>, active: Set<string>, ids: Array<string | null>) {
  const relevant = controls.filter(offer => matchesPromotion(offer, ids));
  return !relevant.length || relevant.some(offer => active.has(offer.id));
}

export { applyOffers, type Offer } from "./offer-pricing.ts";
