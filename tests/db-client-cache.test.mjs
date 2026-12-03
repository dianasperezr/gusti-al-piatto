import "./helpers/render-components.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    "server-only": "export {};",
    "@prisma/adapter-pg": "export class PrismaPg { constructor(options) { this.options = options; } }",
    "@/generated/prisma/client": "export const PrismaClient = globalThis.testPrismaClient;",
  };
  return Object.hasOwn(mocks, specifier) ? { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]) + (specifier === "@/generated/prisma/client" ? "#" + globalThis.testPrismaVersion : ""), shortCircuit: true } : nextResolve(specifier, context);
} });

test("la recarga reemplaza el cliente anterior y reutiliza el nuevo sin tocar datos", async () => {
  const previousUrl = process.env.DATABASE_URL;
  const previousEnvironment = process.env.NODE_ENV;
  const previousClient = globalThis.gustiDb;
  const previousConstructor = globalThis.gustiDbConstructor;
  const clients = [];
  const makeClient = () => class {
    disconnected = 0;
    constructor() { clients.push(this); }
    async $disconnect() { this.disconnected++; }
  };
  try {
    process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
    process.env.NODE_ENV = "development";
    // Reproduce the unversioned singleton left by the old implementation.
    const OldClient = makeClient();
    const old = new OldClient();
    globalThis.gustiDb = old;
    delete globalThis.gustiDbConstructor;
    globalThis.testPrismaClient = makeClient();
    globalThis.testPrismaVersion = 1;
    const firstModule = await import("../src/lib/db.ts?cache-test=1");
    const first = firstModule.db();
    assert.notEqual(first, old);
    assert.equal(old.disconnected, 1);
    assert.equal(firstModule.db(), first);
    const reloadedModule = await import("../src/lib/db.ts?cache-test=2");
    assert.equal(reloadedModule.db(), first, "Una recarga con el mismo cliente reutiliza el pool");

    globalThis.testPrismaClient = makeClient();
    globalThis.testPrismaVersion = 2;
    const regeneratedModule = await import("../src/lib/db.ts?cache-test=3");
    const regenerated = regeneratedModule.db();
    assert.notEqual(regenerated, first);
    assert.equal(first.disconnected, 1);
    assert.equal(regeneratedModule.db(), regenerated);
    assert.equal(regenerated.disconnected, 0);
    assert.equal(clients.length, 3);
    process.env.NODE_ENV = "production";
    globalThis.testPrismaClient = makeClient();
    globalThis.testPrismaVersion = 3;
    const productionModule = await import("../src/lib/db.ts?cache-test=4");
    assert.equal(productionModule.db(), regenerated, "Los bundles de producción comparten un solo pool");
    assert.equal(clients.length, 3);
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousUrl;
    if (previousEnvironment === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnvironment;
    globalThis.gustiDb = previousClient;
    globalThis.gustiDbConstructor = previousConstructor;
    delete globalThis.testPrismaClient;
    delete globalThis.testPrismaVersion;
  }
});
