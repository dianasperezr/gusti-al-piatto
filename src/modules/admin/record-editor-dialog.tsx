"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type MouseEventHandler, type ReactNode } from "react";

export function EditorDialog({ header, children, onClose }: {
  header: (heading: string, close: MouseEventHandler<HTMLButtonElement>) => ReactNode; children: ReactNode; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useId();
  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const viewport = window.visualViewport;
    function resize() {
      if (!viewport || !panel) return;
      const top = Math.max(0, viewport.offsetTop);
      panel.style.setProperty("--editor-viewport-top", top + "px");
      panel.style.setProperty("--editor-viewport-bottom", Math.max(0, window.innerHeight - viewport.height - top) + "px");
      panel.style.setProperty("--editor-viewport-height", viewport.height + "px");
      const focused = document.activeElement;
      const scroller = body.current;
      if (scroller && focused && scroller.contains(focused)) {
        const bounds = scroller.getBoundingClientRect();
        const rect = focused.getBoundingClientRect();
        if (rect.bottom > bounds.bottom - 12) scroller.scrollTop += rect.bottom - bounds.bottom + 12;
        else if (rect.top < bounds.top + 12) scroller.scrollTop += rect.top - bounds.top - 12;
      }
    }
    if (!panel.open) panel.showModal();
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, []);
  return <dialog ref={dialog} className="record-editor-dialog" aria-labelledby={heading} onClose={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <header className="record-editor-header">
      {header(heading, event => event.currentTarget.closest("dialog")?.close())}
    </header>
    <div ref={body} className="record-editor-body">{children}</div>
  </dialog>;
}

export function RecordEditorDialog({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  return <EditorDialog onClose={() => router.replace(closeHref, { scroll: false })} header={(heading, close) => <>
    <h2 id={heading}>{title}</h2>
    <button type="button" className="button" aria-label="Cerrar editor" onClick={close}><X size={20} aria-hidden="true" /></button>
  </>}>{children}</EditorDialog>;
}
