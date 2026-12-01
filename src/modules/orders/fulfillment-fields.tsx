"use client";

import Image from "next/image";
import { MapPin, Store, Truck, X } from "lucide-react";
import { useId, useRef } from "react";
import type { Fulfillment } from "./checkout";
import type { OrderSettings } from "./settings";

export function FulfillmentFields({ value, onChange, settings, disabled }: {
  value: Fulfillment; onChange: (value: Fulfillment) => void; settings: OrderSettings; disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const group = useId();
  return <fieldset className="fulfillment-fields" disabled={disabled}>
    <legend>¿Cómo quieres recibir tu pedido?</legend>
    <div className="fulfillment-modes">
      <label data-selected={value.mode === "restaurant"}><input type="radio" name={group} checked={value.mode === "restaurant"}
        onChange={() => onChange({ ...value, mode: "restaurant", deliveryAccepted: false })} /><Store size={20} />Pedido en restaurante</label>
      {settings.deliveryEnabled && <label data-selected={value.mode === "delivery"}><input type="radio" name={group} checked={value.mode === "delivery"}
        onChange={() => dialog.current?.showModal()} /><Truck size={20} />Pedido a domicilio</label>}
    </div>
    {value.mode === "restaurant" ? <>
      <label>Servicio<select value={value.service} onChange={event => onChange({ ...value, service: event.target.value === "table" ? "table" : "pickup" })}>
        <option value="pickup">Recoger en el restaurante</option><option value="table">Estoy en una mesa</option>
      </select></label>
      {value.service === "table" && <label>Mesa o referencia (opcional)<input value={value.table} maxLength={40} placeholder="Ej. Mesa 4"
        onChange={event => onChange({ ...value, table: event.target.value })} /></label>}
    </> : <>
      <button type="button" className="button small" onClick={() => dialog.current?.showModal()}><MapPin size={16} />Consultar zona de entrega</button>
      <label>Dirección de entrega<textarea value={value.address} maxLength={300} rows={2} placeholder="Calle, número y referencias"
        onChange={event => onChange({ ...value, address: event.target.value })} required /></label>
    </>}
    <dialog ref={dialog} className="delivery-dialog" aria-labelledby={heading}>
      <header><h2 id={heading}>Zona de entrega a domicilio</h2><button type="button" className="button" aria-label="Cerrar zona de entrega" onClick={() => dialog.current?.close()}><X size={20} /></button></header>
      {settings.deliveryImageId && <div className="delivery-map"><Image src={"/media/" + settings.deliveryImageId} alt="Zona de entrega del restaurante" fill sizes="(max-width: 640px) 90vw, 560px" unoptimized /></div>}
      <p className="delivery-description">{settings.deliveryDescription || "Confirma con el restaurante que tu dirección está dentro de su zona de entrega."}</p>
      <div className="form-footer">
        <button type="button" className="button" onClick={() => dialog.current?.close()}>Volver</button>
        <button type="button" className="button primary" onClick={() => { onChange({ ...value, mode: "delivery", deliveryAccepted: true }); dialog.current?.close(); }}>Mi dirección está dentro de la zona</button>
      </div>
    </dialog>
  </fieldset>;
}
