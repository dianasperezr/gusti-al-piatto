import { z } from "zod";
import { defaultSelections } from "../products/selections.ts";
import { formatPrice, type Currency } from "../catalog/pricing.ts";
import type { MonetarySettings } from "../currencies/settings.ts";

export const lineNote = z.string().trim().max(160);
export const fulfillmentFields = z.object({
  mode: z.enum(["restaurant", "delivery"]).default("restaurant"),
  service: z.enum(["pickup", "table"]).default("pickup"),
  table: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300).default(""),
  deliveryAccepted: z.boolean().default(false),
}).strict();
export type Fulfillment = z.output<typeof fulfillmentFields>;
export const defaultFulfillment: Fulfillment = { mode: "restaurant", service: "pickup", table: "", address: "", deliveryAccepted: false };
export const fulfillment = fulfillmentFields.superRefine((value, context) => {
  if (value.mode === "delivery" && (!value.address || !value.deliveryAccepted)) {
    context.addIssue({ code: "custom", message: "Confirma la zona de entrega e indica la dirección.", path: ["address"] });
  }
}).transform(value => value.mode === "delivery" ? { ...value, service: "pickup" as const, table: "" }
  : { ...value, address: "", deliveryAccepted: false, table: value.service === "table" ? value.table : "" });
export const orderBody = z.object({
  fulfillment: fulfillment.default(defaultFulfillment),
  currency: z.enum(["MXN", "USD"]),
  lines: z.array(z.object({
    id: z.uuid(), quantity: z.number().int().min(1).max(20),
    selections: defaultSelections, note: lineNote.default(""),
  }).strict()).min(1).max(25),
  name: z.string().trim().min(1, "Indica tu nombre para realizar el pedido.").max(80),
  note: z.string().trim().max(300).default(""),
  confirmation: z.object({ id: z.uuid(), fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }).optional(),
}).strict();

export type OrderInput = z.output<typeof orderBody>;
export type OrderLine = {
  id: string; name: string; quantity: number; selections: OrderInput["lines"][number]["selections"]; note: string;
  unit: number; baseUnit: number; subtotal: number; discount: number; total: number; labels: string[]; offers: string[]; components: string[];
};
export type OrderSummary = {
  reference: string; lines: OrderLine[]; subtotal: number; discount: number; total: number;
  currency: Currency; baseCurrency: Currency; baseTotal: number; name: string; note: string;
  fulfillment?: Fulfillment;
  exchange: Pick<MonetarySettings, "rate" | "direction" | "updatedAt" | "guaranteed">;
};
export type QuoteReply = { id: string; fingerprint: string; summary: OrderSummary; changed?: boolean; url?: string; submissionError?: string };

const oneLine = (value: string) => value.replace(/\s+/gu, " ").trim();

export function whatsappMessage(summary: OrderSummary, introduction: string) {
  const lines = summary.lines.map(line => [
    `${line.quantity} × ${line.name}`,
    ...line.labels,
    ...line.components.map(component => "Incluye: " + component),
    ...(line.note ? ["Nota del platillo: " + oneLine(line.note)] : []),
  ].join("\n"));
  return [
    oneLine(introduction),
    ...fulfillmentDescription(summary.fulfillment),
    lines.join("\n\n"),
    [
      ...(summary.name ? ["Nombre: " + oneLine(summary.name)] : []),
      ...(summary.note ? ["Notas generales: " + oneLine(summary.note)] : []),
      "Total: " + formatPrice(summary.total, summary.currency),
    ].join("\n"),
  ].filter(Boolean).join("\n\n");
}

export function fulfillmentDescription(value: Fulfillment = defaultFulfillment) {
  return value.mode === "delivery" ? ["Pedido a domicilio", ...(value.address ? ["Dirección: " + oneLine(value.address)] : [])]
    : [value.service === "table" ? "Pedido en restaurante · En mesa" : "Pedido en restaurante · Para recoger",
      ...(value.service === "table" && value.table ? ["Mesa: " + oneLine(value.table)] : [])];
}
