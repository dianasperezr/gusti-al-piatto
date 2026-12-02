export type Offer = {
  id: string;
  name: string;
  method: "notice" | "percent" | "multibuy" | "availability" | "fixed" | "price";
  amount: number;
  minimum: number;
  priority: number;
  stacking: boolean;
  targets: string[];
  description?: string;
  restrictions?: string;
  scopeLabel?: string;
};

export const isDiscountOffer = (offer: Pick<Offer, "method">) => !["notice", "availability"].includes(offer.method);

function discountFor(unit: number, quantity: number, total: number, offer: Offer) {
  const groups = Math.floor(quantity / offer.minimum);
  return offer.method === "percent" ? Math.round(total * offer.amount / 100)
    : offer.method === "multibuy" ? unit * (offer.minimum - offer.amount) * groups
    : offer.method === "fixed" ? offer.amount * groups
    : Math.max(0, unit * offer.minimum - offer.amount) * groups;
}

export function applyOffers(unit: number, quantity: number, offers: Offer[]) {
  let total = unit * quantity;
  const applied: string[] = [];
  const eligible = offers.filter(offer => isDiscountOffer(offer) && offer.minimum <= quantity)
    .sort((a, b) => b.priority - a.priority || discountFor(unit, quantity, total, b) - discountFor(unit, quantity, total, a) || a.id.localeCompare(b.id));
  for (const offer of eligible) {
    if (applied.length && !offer.stacking) continue;
    const discount = discountFor(unit, quantity, total, offer);
    if (discount <= 0) continue;
    total = Math.max(0, total - discount);
    applied.push(offer.name);
    if (!offer.stacking || total === 0) break;
  }
  return { total, applied };
}
