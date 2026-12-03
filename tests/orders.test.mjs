import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeNumber } from "../src/modules/orders/settings.ts";
import { orderBody, whatsappMessage, fulfillmentDescription, defaultFulfillment } from "../src/modules/orders/checkout.ts";
import { cartIdentity, parseCart } from "../src/modules/orders/cart.ts";

const id = "58c4e858-06d8-4674-9979-69b4eca168ba";

test("el número internacional queda normalizado y el indicativo opcional debe coincidir", () => {
  assert.deepEqual(normalizeNumber("+52 (55) 1234-5678", "+52"), { whatsapp: "525512345678", countryCode: "52" });
  assert.equal(normalizeNumber("00525512345678", "").whatsapp, "525512345678");
  assert.throws(() => normalizeNumber("+1 555 010 0100", "52"), /número internacional/);
});

test("el checkout rechaza importes persistidos por el cliente, cantidades inválidas y nombre vacío", () => {
  const body = { currency: "MXN", name: "Ana Pérez", lines: [{ id, quantity: 2 }] };
  assert.equal(orderBody.safeParse(body).success, true);
  assert.equal(orderBody.safeParse({ currency: "MXN", lines: [{ id, quantity: 2 }] }).success, false);
  assert.equal(orderBody.safeParse({ ...body, name: "   " }).success, false);
  assert.equal(orderBody.safeParse({ ...body, total: 1 }).success, false);
  assert.equal(orderBody.safeParse({ ...body, lines: [{ id, quantity: -2 }] }).success, false);
});

test("el pedido conserva restaurante por defecto y exige dirección y aceptación para domicilio", () => {
  const body = { currency: "MXN", name: "Ana Pérez", lines: [{ id, quantity: 1 }] };
  assert.deepEqual(orderBody.parse(body).fulfillment, defaultFulfillment);
  assert.equal(orderBody.safeParse({ ...body, fulfillment: { mode: "delivery", address: "Calle de prueba 4" } }).success, false);
  assert.equal(orderBody.safeParse({ ...body, fulfillment: { mode: "delivery", deliveryAccepted: true, address: " " } }).success, false);
  const delivery = orderBody.parse({ ...body, fulfillment: { mode: "delivery", deliveryAccepted: true, address: " Calle de prueba 4 ", table: "10" } }).fulfillment;
  assert.equal(delivery.table, "");
  assert.deepEqual(fulfillmentDescription(delivery), ["Pedido a domicilio", "Dirección: Calle de prueba 4"]);
  const table = orderBody.parse({ ...body, fulfillment: { mode: "restaurant", service: "table", table: "Mesa 3", address: "Dirección anterior" } }).fulfillment;
  assert.equal(table.address, "");
  assert.deepEqual(fulfillmentDescription(table), ["Pedido en restaurante · En mesa", "Mesa: Mesa 3"]);
  assert.deepEqual(fulfillmentDescription(), ["Pedido en restaurante · Para recoger"]);
});

test("se conserva el carrito antiguo y las selecciones equivalentes se consideran iguales", () => {
  assert.equal(parseCart(JSON.stringify({ [id]: 2 }))[id].quantity, 2);
  const left = [{ group: "Extras", choices: ["Queso", "Tocino"] }];
  const right = [{ group: "Extras", choices: ["Tocino", "Queso"] }];
  assert.equal(cartIdentity(id, left, " Sin cebolla "), cartIdentity(id, right, "Sin cebolla"));
  assert.notEqual(cartIdentity(id, left), cartIdentity(id, right, "Sin cebolla"));
});

test("la lectura local descarta líneas dañadas y conserva las variantes válidas", () => {
  const valid = { id, quantity: 2, selections: [{ group: " Tamaño ", choices: [" Grande "] }], observedBaseUnit: 12000 };
  const cart = parseCart(JSON.stringify({
    valid,
    quantity: { ...valid, quantity: 21 },
    choice: { ...valid, selections: [{ group: "Tamaño", choices: [false] }] },
    price: { ...valid, observedBaseUnit: 1.5 },
    note: { ...valid, note: "x".repeat(161) },
  }));
  assert.deepEqual(cart, { valid: { ...valid, selections: [{ group: "Tamaño", choices: ["Grande"] }], note: "" } });
});

test("el mensaje de WhatsApp incluye artículos y notas con un único importe total", () => {
  const message = whatsappMessage({
    reference: "ORD-TEST", lines: [{ id, name: "Hamburguesa", quantity: 2, selections: [], note: "Sin cebolla",
      unit: 1100, baseUnit: 22000, subtotal: 2200, discount: 200, total: 2000, labels: ["Tamaño: Grande"],
      offers: ["Martes"], components: [] }],
    currency: "USD", baseCurrency: "MXN", baseTotal: 40000, subtotal: 2200, discount: 200, total: 2000,
    name: "", note: "Sin cubiertos", exchange: { rate: 20, direction: "mxn-per-usd", updatedAt: "", guaranteed: false },
  }, "Hola");
  assert.match(message, /2 × Hamburguesa/);
  assert.match(message, /Nota del platillo: Sin cebolla/);
  assert.match(message, /Tamaño: Grande/);
  assert.match(message, /Notas generales: Sin cubiertos/);
  assert.match(message, /Total: USD\s20\.00$/u);
  assert.doesNotMatch(message, /Subtotal|Precio unitario|Descuento|Referencia|Gracias|Moneda principal|Tipo de cambio|Nombre:/i);
  assert.equal([...message.matchAll(/\b(?:USD|MXN)\b/g)].length, 1);

  const withoutNotes = whatsappMessage({
    reference: "ORD-TEST-2", lines: [{ id, name: "Hamburguesa", quantity: 1, selections: [], note: "",
      unit: 1100, baseUnit: 22000, subtotal: 1100, discount: 0, total: 1100, labels: [],
      offers: [], components: [] }],
    currency: "MXN", baseCurrency: "MXN", baseTotal: 1100, subtotal: 1100, discount: 0, total: 1100,
    name: "Ana Pérez", note: "", exchange: { rate: 1, direction: "mxn-per-usd", updatedAt: "", guaranteed: false },
  }, "Hola");
  assert.match(withoutNotes, /Nombre: Ana Pérez/);
  assert.doesNotMatch(withoutNotes, /Nota del platillo:|Notas generales:/);
});
