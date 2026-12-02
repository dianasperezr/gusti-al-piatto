import type { Offer } from "./offer-pricing";
import { promotionConditions, promotionTitle } from "./presentation";

export function ItemPromotions({ offers, amount }: { offers: Offer[]; amount: (cents: number) => string }) {
  if (!offers.length) return null;
  return <section className="product-promotions" aria-label="Promociones disponibles">
    <h3>Promoción disponible</h3>
    {offers.map(offer => <article key={offer.id}>
      <strong>{promotionTitle(offer)}{["fixed", "price"].includes(offer.method) && " · " + amount(offer.amount)}</strong>
      <h4>{offer.name}</h4>
      {offer.scopeLabel && <p>{offer.scopeLabel}</p>}
      {offer.description && <p>{offer.description}</p>}
      {promotionConditions(offer) && <p>{promotionConditions(offer)}</p>}
      {offer.restrictions && <p>{offer.restrictions}</p>}
      {!offer.stacking && !["notice", "availability"].includes(offer.method) && <small>No acumulable con otras promociones.</small>}
    </article>)}
  </section>;
}
