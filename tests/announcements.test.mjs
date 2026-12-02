import "./helpers/render-components.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { announcementOptions, selectAnnouncement } from "../src/modules/announcements/rules.ts";
const { AnnouncementPopup } = await import("../src/modules/announcements/popup.tsx");
const timezone = "America/Mexico_City";
const base = { id: "a", name: "Aviso", description: "Oferta", published: true, active: true, archivedAt: null,
  options: {}, position: 0, media: { src: "/media/photo", video: false } };
const select = (records, date = "2026-12-02T18:00:00Z") => selectAnnouncement(records, new Date(date), timezone);

test("los avisos respetan la hora del restaurante, incluyen el inicio y excluyen el fin", () => {
  const record = { ...base, options: { starts: "2026-12-02T12:00", ends: "2026-12-02T13:00" } };
  assert.equal(select([record], "2026-12-02T17:59:59Z"), null);
  assert.equal(select([record]).id, "a");
  assert.equal(select([record], "2026-12-02T18:59:59Z").id, "a");
  assert.equal(select([record], "2026-12-02T19:00:00Z"), null);
});
test("el horario nocturno del aviso pertenece al día en que comienza", () => {
  const record = { ...base, options: { days: [2], opens: "22:00", closes: "02:00" } };
  assert.equal(select([record], "2026-12-02T05:59:00Z").id, "a");
  assert.equal(select([record], "2026-12-02T07:59:00Z").id, "a");
  assert.equal(select([record], "2026-12-02T08:00:00Z"), null);
  assert.equal(select([record], "2026-12-03T05:59:00Z"), null);
});
test("solo se elige un aviso, con prioridad y orden deterministas", () => {
  const low = { ...base, id: "low", options: { priority: 1 } };
  const high = { ...base, id: "high", position: 2, options: { priority: 10 } };
  const first = { ...high, id: "first", position: 1 };
  assert.equal(select([low, high]).id, "high");
  assert.equal(select([high, low, first]).id, "first");
  assert.equal(select([{ ...first, id: "z" }, first]).id, "first");
});
test("desactivados, borradores, archivados, sin multimedia o con opciones dañadas nunca aparecen", () => {
  for (const extra of [{ published: false }, { active: false }, { archivedAt: new Date() }, { media: null },
    { options: { priority: -1 } }, { options: { starts: "2026-12-03T12:00" } }]) {
    assert.equal(select([{ ...base, ...extra }]), null);
  }
  assert.equal(select([]), null);
  assert.equal(select([base]).id, "a");
});
test("el servidor rechaza fechas invertidas, horas incompletas y días inválidos", () => {
  for (const input of [{ starts: "2026-12-03T12:00", ends: "2026-12-02T12:00" },
    { opens: "12:00" }, { closes: "14:00" }, { days: [8] }, { priority: 1000 }]) {
    assert.equal(announcementOptions.safeParse(input).success, false);
  }
  assert.equal(announcementOptions.safeParse({}).success, true);
});
test("el popup ofrece cierre accesible y video automático sin sonido, sin cargarlo antes de abrir", () => {
  assert.equal(renderToStaticMarkup(createElement(AnnouncementPopup, { announcement: null })), "");
  const image = renderToStaticMarkup(createElement(AnnouncementPopup, { announcement: base }));
  assert.match(image, /aria-label="Cerrar aviso"/);
  assert.match(image, /Continuar al menú/);
  assert.match(image, /src="\/media\/photo"/);
  const video = renderToStaticMarkup(createElement(AnnouncementPopup, { announcement: { ...base, media: { src: "/media/video", video: true } } }));
  assert.match(video, /<video[^>]*autoPlay=""[^>]*muted=""[^>]*playsInline=""[^>]*controls=""[^>]*preload="none"/);
  assert.doesNotMatch(video, /src="\/media\/video"/);
});
