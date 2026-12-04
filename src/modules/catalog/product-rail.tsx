"use client";

import { Children, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { railDestination } from "./rail-position";
import "./product-rail.css";

const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (callback: () => void) => {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};
const readMotion = () => window.matchMedia(motionQuery).matches;
const serverMotion = () => true;

export function ProductRail({ children, label, introduction, autoplay = false, seconds = 5 }: {
  children: ReactNode; label: string; introduction?: ReactNode; autoplay?: boolean; seconds?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const id = useId();
  const count = Children.count(children);
  const reducedMotion = useSyncExternalStore(subscribeMotion, readMotion, serverMotion);
  const [paused, setPaused] = useState(false);
  const hover = useRef(false);
  const visible = useRef(false);
  const drag = useRef<{ pointer: number; x: number; scroll: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);

  function move(direction: 1 | -1, smooth: boolean) {
    const node = track.current;
    if (!node) return;
    const cards = Array.from(node.children) as HTMLElement[];
    const positions = cards.map(card => card.offsetLeft - (cards[0]?.offsetLeft ?? 0));
    node.scrollTo({ left: railDestination(positions, node.scrollLeft, node.scrollWidth - node.clientWidth, direction), behavior: smooth ? "smooth" : "instant" });
  }

  useEffect(() => {
    const node = track.current;
    if (!node || !autoplay || paused || reducedMotion || count < 2) return;
    const observer = new IntersectionObserver(([entry]) => { visible.current = entry.isIntersecting && entry.intersectionRatio >= .3; }, { threshold: [.3] });
    observer.observe(node);
    const timer = window.setInterval(() => {
      if (!document.hidden && visible.current && !hover.current && !node.contains(document.activeElement) && !document.querySelector("dialog[open]")) move(1, true);
    }, seconds * 1000);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [autoplay, paused, reducedMotion, seconds, count]);

  return <div className="product-rail" role="region" aria-roledescription="carrusel" aria-label={label}>
    <div className="product-rail-controls">
      <h3 className="group-title">{label}</h3>
      {count > 1 && <div className="product-rail-buttons">
      {autoplay && <button type="button" className="button small" disabled={reducedMotion} aria-controls={id}
        aria-label={(paused || reducedMotion ? "Iniciar" : "Pausar") + " avance automático de " + label}
        title={reducedMotion ? "El dispositivo tiene activada la preferencia de reducir movimiento" : undefined}
        onClick={() => setPaused(value => !value)}>{paused || reducedMotion ? <Play size={16} /> : <Pause size={16} />}{paused || reducedMotion ? "Pausado" : "Pausar"}</button>}
      <button type="button" className="button small" aria-controls={id} aria-label={"Platillos anteriores de " + label} onClick={() => { setPaused(true); move(-1, !reducedMotion); }}><ChevronLeft size={20} /></button>
      <button type="button" className="button small" aria-controls={id} aria-label={"Platillos siguientes de " + label} onClick={() => { setPaused(true); move(1, !reducedMotion); }}><ChevronRight size={20} /></button>
      </div>}
    </div>
    {introduction}
    <div ref={track} id={id} className="product-rail-track" tabIndex={count > 1 ? 0 : undefined} aria-label={"Desplazar platillos de " + label}
      onPointerEnter={event => { if (event.pointerType === "mouse") hover.current = true; }}
      onPointerLeave={() => { hover.current = false; if (drag.current && !drag.current.moved) drag.current = null; }}
      onFocusCapture={() => setPaused(true)} onWheel={() => setPaused(true)}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault(); setPaused(true); move(event.key === "ArrowRight" ? 1 : -1, !reducedMotion);
      }}
      onPointerDown={event => {
        setPaused(true); skipClick.current = false;
        if (event.pointerType === "mouse" && event.button === 0) drag.current = { pointer: event.pointerId, x: event.clientX, scroll: event.currentTarget.scrollLeft, moved: false };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.pointer !== event.pointerId) return;
        if (event.buttons !== 1) { drag.current = null; delete event.currentTarget.dataset.dragging; return; }
        const delta = event.clientX - start.x;
        if (!start.moved && Math.abs(delta) < 6) return;
        start.moved = true; skipClick.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.dataset.dragging = "true";
        event.currentTarget.scrollLeft = start.scroll - delta;
        event.preventDefault();
      }}
      onPointerUp={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        drag.current = null; delete event.currentTarget.dataset.dragging;
        window.setTimeout(() => { skipClick.current = false; }, 0);
      }}
      onPointerCancel={event => { drag.current = null; skipClick.current = false; delete event.currentTarget.dataset.dragging; }}
      onLostPointerCapture={event => { drag.current = null; delete event.currentTarget.dataset.dragging; }}
      onDragStart={event => event.preventDefault()}
      onClickCapture={event => { if (skipClick.current) { event.preventDefault(); event.stopPropagation(); skipClick.current = false; } }}>
      {children}
    </div>
  </div>;
}
