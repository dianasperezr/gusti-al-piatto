import { productStatuses, statusFor, type StatusFlags } from "./product-status";

export function StatusField({ record }: { record?: StatusFlags | null }) {
  return <label>Estado del registro<select name="productStatus" defaultValue={statusFor(record ?? undefined)}>
    {Object.entries(productStatuses).map(([value, state]) => <option key={value} value={value}>{state.label}</option>)}
  </select><small>Activo: habilitado según su programación. Borrador: pendiente de activar. Desactivado: fuera de uso, conserva su información.</small></label>;
}
