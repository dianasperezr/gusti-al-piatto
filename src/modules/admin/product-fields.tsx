import type { Content } from "@/generated/prisma/client";
import type { MonetarySettings } from "@/modules/currencies/settings";
import { convertCatalogCents } from "@/modules/catalog/pricing";
import { MediaPicker, type MediaOption } from "@/modules/media/picker";
import { mapOptionAmounts } from "@/modules/products/options";
import { VariantEditor } from "@/modules/products/variant-editor";
import { CategoryOptions, type CategoryOption } from "./category-options";
import { parseOptions } from "./config";
import { productStatuses, statusFor } from "./product-status";

export function ProductFields({ record, category, categories, media, money }: {
  record?: Content & { gallery: { mediaId: string }[] } | null;
  category?: string | null; categories: CategoryOption[]; media: MediaOption[]; money: MonetarySettings;
}) {
  const options = parseOptions("PRODUCT", record?.options ?? { available: true });
  const toMxn = (amount: number) => convertCatalogCents(amount, money.base, "MXN", money);
  return <div className="product-editor-fields">
    <input type="hidden" name="pricingCurrency" value="MXN" />
    <section className="product-main-fields" aria-label="Datos principales">
      <label className="product-sheet-id">ID de Google Sheets<input name="externalId" maxLength={160} defaultValue={record?.externalId ?? ""} placeholder="Opcional" /></label>
      <div className="product-name-price">
        <label>Nombre del platillo<input name="name" required maxLength={120} defaultValue={record?.name} placeholder="Ej. Pizza margarita" /></label>
        <label>Precio (MXN)<input name="price" type="number" min="0" max="1000000" step="0.01" required defaultValue={(toMxn(record?.priceCents ?? 0) / 100).toFixed(2)} /></label>
      </div>
      <label>Categoría<select name="productCategory" defaultValue={category ?? ""}>
        <option value="">Sin categoría</option><CategoryOptions categories={categories} />
      </select></label>
      <label>Estado del registro<select name="productStatus" defaultValue={statusFor(record ?? undefined)}>
        {Object.entries(productStatuses).map(([value, state]) => <option key={value} value={value}>{state.label}</option>)}
      </select></label>
    </section>
    <section className="product-copy-fields" aria-label="Descripciones e ingredientes">
      <h3>Descripciones e ingredientes</h3>
      <label>Descripción corta<textarea name="description" rows={2} maxLength={2000} defaultValue={record?.description} placeholder="Un resumen para el menú" /></label>
      <label>Descripción completa<textarea name="details" rows={4} maxLength={2000} defaultValue={options.details} /></label>
      <label>Ingredientes<textarea name="ingredients" rows={3} defaultValue={options.ingredients.join("\n")} placeholder="Un ingrediente por línea" /></label>
    </section>
    <VariantEditor initial={mapOptionAmounts(options.groups, toMxn)} media={media} />
    <section className="product-media-fields" aria-label="Multimedia">
      <MediaPicker label="Fotos y videos del platillo" name="mediaSequence" multiple ordered cover initial={media}
        selected={[...new Set([record?.mediaId, ...record?.gallery.map(item => item.mediaId) ?? []].filter((id): id is string => !!id))]} />
    </section>
    <label className="check product-availability"><input name="available" type="checkbox" defaultChecked={options.available} />Disponible para agregar al carrito</label>
  </div>;
}
