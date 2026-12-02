"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import type { Announcement } from "./rules";
import "./popup.css";

export function AnnouncementPopup({ announcement, onDismiss }: { announcement?: Announcement | null; onDismiss?: () => void }) {
  // Snapshot the arrival: background menu refreshes must never reopen a dismissed notice.
  const [arrival] = useState(announcement);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const dismissed = useRef(false);
  const heading = useId();
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!arrival || dismissed.current) return;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    const player = video.current;
    if (player) {
      player.muted = true;
      player.src = arrival.media.src;
      void player.play().catch(() => { if (!dismissed.current) setBlocked(true); });
    }
    return () => { player?.pause(); };
  }, [arrival]);
  if (!arrival) return null;
  const close = () => dialog.current?.close();
  return <dialog ref={dialog} className="announcement-dialog" aria-labelledby={heading}
    onClick={event => { if (event.target === event.currentTarget) close(); }} onClose={() => {
      dismissed.current = true;
      const player = video.current;
      if (player) { player.pause(); player.removeAttribute("src"); player.load(); }
      onDismiss?.();
    }}>
    <article className="announcement-panel">
      <header><h2 id={heading}>{arrival.name}</h2><button className="announcement-close" type="button" autoFocus aria-label="Cerrar aviso" onClick={close}><X size={24} /></button></header>
      <div className="announcement-media">
        {arrival.media.video ? <video ref={video} poster={arrival.media.poster} autoPlay muted playsInline controls preload="none"
          aria-label={arrival.name} onPlaying={() => setBlocked(false)} onError={() => setFailed(true)} />
          : <Image src={arrival.media.src} alt={arrival.name} fill sizes="(max-width: 600px) 100vw, 450px" unoptimized onError={() => setFailed(true)} />}
        {blocked && !failed && <button type="button" className="announcement-play" onClick={() => {
          void video.current?.play().catch(() => setBlocked(true));
        }}><Play size={20} />Reproducir video</button>}
        {failed && <p className="announcement-error" role="alert">No se pudo cargar el archivo. Puedes cerrar el aviso y continuar al menú.</p>}
      </div>
      <footer>{arrival.description && <p>{arrival.description}</p>}<button type="button" onClick={close}>Continuar al menú</button></footer>
    </article>
  </dialog>;
}
