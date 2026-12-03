"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { convertCents, formatPrice, type CatalogItem, type Currency } from "./pricing";
import type { MonetarySettings } from "../currencies/settings";
import type { Selections } from "../products/options";

export function ItemOptions({ item, currency, base, rate, money, onAdd, initial = [], submitLabel = "Agregar a mi pedido", disabled = false }: {
  item: CatalogItem; currency: Currency; base: Currency; rate: number; money: MonetarySettings; initial?: Selections; submitLabel?: string; onAdd: (selections: Selections) => void;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  const [picks, setPicks] = useState(initial);
  const readChoices = (form: HTMLFormElement) => {
    const data = new FormData(form);
    return item.groups.map(group => ({ group: group.name,
      choices: group.choices.filter(choice => data.getAll(group.name).includes(choice.name)).map(choice => choice.name) }));
  };
  const remaining = item.groups.filter(group => (picks.find(pick => pick.group === group.name)?.choices.length ?? 0) < group.min).length;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = new FormData(event.currentTarget);
    const selected = item.groups.map(group => ({
      group: group.name,
      choices: group.choices.filter(choice => form.getAll(group.name).includes(choice.name)).map(choice => choice.name),
    }));
    const invalid = item.groups.find((group, index) => selected[index].choices.length < group.min || selected[index].choices.length > group.max);
    if (invalid) {
      setError("Selecciona entre " + invalid.min + " y " + invalid.max + " opciones en " + invalid.name + ".");
      return;
    }
    setError("");
    onAdd(selected.filter(group => group.choices.length > 0));
  }
  return <form className="action-form item-options" aria-label={"Variantes de " + item.name} onSubmit={submit}
    onChange={event => { setPicks(readChoices(event.currentTarget)); setError(""); }}>
    <div className="variant-introduction"><h3>Elige tus variantes</h3><p>Personaliza tu platillo a tu gusto.</p></div>
    {item.groups.map(group => <fieldset className="variant-group" key={group.name}><legend>{group.name} · {group.min === 0 ? "Opcional" : "Obligatorio"}</legend>
      <p className="variant-group-hint">{group.max === 1 ? "Elige una opción" : group.min ? `Elige de ${group.min} a ${group.max} opciones` : `Elige hasta ${group.max} opciones`}</p>
      <div className="variant-choice-grid" data-photos={group.choices.some(choice => !!choice.mediaId)}>
      {group.choices.map(choice => <label className={"check variant-choice" + (choice.mediaId ? " variant-choice-photo" : "")} key={choice.name}>
        <input type={group.max === 1 ? "radio" : "checkbox"} name={group.name} value={choice.name} defaultChecked={initial.some(pick => pick.group === group.name && pick.choices.includes(choice.name))} required={group.max === 1 && group.min === 1} />
        {choice.mediaId && <span className="variant-choice-image"><Image src={"/media/" + choice.mediaId} alt={choice.name} fill sizes="(max-width: 600px) 42vw, 250px" unoptimized /></span>}
        <span className="variant-choice-copy"><strong>{choice.name}</strong><small>{choice.cents ? "+" + formatPrice(convertCents(choice.cents, base, currency, rate, money), currency, money) : "Sin costo adicional"}</small></span>
      </label>)}
      {group.min === 0 && group.max === 1 && <label className="check variant-choice"><input type="radio" name={group.name} value="" defaultChecked={!initial.some(pick => pick.group === group.name && pick.choices.length)} /> Sin complemento</label>}
      </div>
    </fieldset>)}
    <div className="product-submit-bar">
      {error ? <p className="form-error" role="alert">{error}</p> : <p className="variant-progress" role="status">{remaining ? `Completa ${remaining} ${remaining === 1 ? "selección obligatoria" : "selecciones obligatorias"}` : "Tu selección está lista"}</p>}
      <button className="button primary" type="submit" disabled={disabled}>{submitLabel}</button>
    </div>
  </form>;
}
