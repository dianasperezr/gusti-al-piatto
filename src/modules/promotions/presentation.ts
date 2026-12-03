import { applyOffers, isDiscountOffer, type Offer } from "./offer-pricing.ts";

export function primaryItemPromotion(offers: Offer[], unit: number) {
  const discounts = offers.filter(isDiscountOffer);
  const candidates = discounts.length ? discounts : offers;
  const savingPerUnit = (offer: Offer) => {
    const quantity = offer.minimum;
    return (unit * quantity - applyOffers(unit, quantity, [offer]).total) / quantity;
  };
  return [...candidates].sort((a, b) => b.priority - a.priority || savingPerUnit(b) - savingPerUnit(a) || a.id.localeCompare(b.id))[0];
}

export function promotionTitle(offer: Pick<Offer, "method" | "minimum" | "amount">) {
  if (offer.method === "multibuy") return `${offer.minimum}×${offer.amount} · Lleva ${offer.minimum} y paga ${offer.amount}`;
  if (offer.method === "percent") return `${offer.amount}% de descuento`;
  if (offer.method === "availability") return "Disponible por temporada u horario";
  if (offer.method === "fixed") return "Descuento fijo";
  if (offer.method === "price") return "Precio promocional por grupo";
  return "Promoción especial";
}

export function promotionConditions(offer: Pick<Offer, "method" | "minimum" | "amount">) {
  if (offer.method === "multibuy") return `Por cada ${offer.minimum} unidades del mismo platillo, pagas ${offer.amount}. Las unidades restantes se cobran a precio regular. Puedes elegir variantes distintas; sus adicionales se cobran aparte.`;
  if (offer.method === "percent") return `${offer.minimum > 1 ? `A partir de ${offer.minimum} unidades del mismo platillo. ` : ""}El descuento se aplica al precio base. Los adicionales de variantes se cobran aparte.`;
  return "";
}
