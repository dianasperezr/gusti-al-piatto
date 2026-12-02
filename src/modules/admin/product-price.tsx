"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { saveProductPrice } from "./product-price-action";
import type { FormStatus } from "./content-actions";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export function ProductPrice({ id, name, priceCents, disabled }: {
  id: string; name: string; priceCents: number; disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<FormStatus>({});
  const { register, reset, handleSubmit } = useForm<{ price: string }>();
  return <div className="product-quick-price">
    {editing ? <form onSubmit={handleSubmit(({ price }) => startTransition(async () => {
      try {
        const result = await saveProductPrice(id, price);
        setMessage(result);
        if (!result.error) setEditing(false);
      } catch { setMessage({ error: "No se pudo guardar. Inténtalo de nuevo." }); }
    }))} aria-label={"Editar precio de " + name}>
      <label>Precio base (MXN)<input {...register("price")} type="number" min="0" max="1000000" step="0.01" required autoFocus disabled={pending || disabled} /></label>
      <div className="product-price-actions">
        <button className="button small primary" disabled={pending || disabled}>{pending ? "Guardando…" : "Guardar"}</button>
        <button className="button small" type="button" disabled={pending} onClick={() => { setEditing(false); setMessage({}); }}>Cancelar</button>
      </div>
    </form> : <button className="price-edit-trigger" type="button" disabled={disabled} aria-label={"Editar precio de " + name} title="Editar precio"
      onClick={() => { reset({ price: (priceCents / 100).toFixed(2) }); setMessage({}); setEditing(true); }}>
      <span><strong>{money.format(priceCents / 100)}</strong><small>MXN</small></span><Pencil size={14} aria-hidden="true" />
    </button>}
    {message.error && <p className="form-error" role="alert">{message.error}</p>}
    {message.success && <p className="form-success" role="status">{message.success}</p>}
  </div>;
}
