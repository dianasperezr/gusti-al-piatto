import assert from "node:assert/strict";
import { test } from "node:test";
import { railDestination } from "../src/modules/catalog/rail-position.ts";

test("las flechas avanzan por tarjeta y vuelven al inicio al llegar al final", () => {
  const positions = [0, 320, 640, 960];
  assert.equal(railDestination(positions, 0, 880, 1), 320);
  assert.equal(railDestination(positions, 320, 880, 1), 640);
  assert.equal(railDestination(positions, 640, 880, 1), 880);
  assert.equal(railDestination(positions, 880, 880, 1), 0);
  assert.equal(railDestination(positions, 880, 880, -1), 640);
  assert.equal(railDestination(positions, 0, 880, -1), 880);
});

test("el carrusel tolera un desplazamiento manual intermedio, redondeos y una sola tarjeta", () => {
  assert.equal(railDestination([0, 320, 640], 140, 500, 1), 320);
  assert.equal(railDestination([0, 320, 640], 140, 500, -1), 0);
  assert.equal(railDestination([0, 320], 499.5, 500, 1), 0);
  assert.equal(railDestination([0], 0, 0, 1), 0);
  assert.equal(railDestination([], 0, 0, -1), 0);
});
