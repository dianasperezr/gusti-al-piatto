import type { Offer } from "./offer-pricing";
import { primaryItemPromotion, promotionConditions, promotionTitle } from "./presentation";

export function ItemPromotions({ offers, unit, amount }: { offers: Offer[]; unit: number; amount: (cents: number) => string }) {
  const offer = primaryItemPromotion(offers, unit);
  if (!offer) return null;
  return <section className="product-promotions" aria-label="Promoción disponible">
    <h3>Promoción disponible</h3>
    <article>
      <strong>{promotionTitle(offer)}{["fixed", "price"].includes(offer.method) && " · " + amount(offer.amount)}</strong>
      <h4>{offer.name}</h4>
      {offer.scopeLabel && <p>{offer.scopeLabel}</p>}
      {offer.description && <p>{offer.description}</p>}
      {promotionConditions(offer) && <p>{promotionConditions(offer)}</p>}
      {offer.restrictions && <p>{offer.restrictions}</p>}
      {!offer.stacking && !["notice", "availability"].includes(offer.method) && <small>No acumulable con otras promociones.</small>}
    </article>
  </section>;
}
