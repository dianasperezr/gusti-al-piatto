"use client";

import { startTransition, useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { FormStatus } from "./content-actions";

export function ActionForm({ action, children, label = "Guardar cambios", confirm, saveDraft = false, successHref, successDialog = false }: {
  action: (state: FormStatus, form: FormData) => Promise<FormStatus>;
  children?: ReactNode;
  label?: string;
  confirm?: string;
  saveDraft?: boolean;
  successHref?: string;
  successDialog?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<FormData>(null);
  const success = useRef<HTMLDialogElement>(null);
  const successTitle = useId();
  const router = useRouter();
  useEffect(() => {
    if (state.success && (successDialog || state.redirectTo)) success.current?.showModal();
  }, [state, successDialog]);
  const saved = !!state.success && !!(successHref || state.redirectTo);
  return (
    <><form action={submit} className="action-form" aria-busy={pending} onSubmit={event => {
      event.preventDefault();
      if (pending || saved) return;
      const values = new FormData(event.currentTarget, event.nativeEvent.submitter);
      if (confirm && dialog.current) {
        confirmation.current = values;
        dialog.current.showModal();
        return;
      }
      startTransition(() => submit(values));
    }}>
      {children}
      <div className="form-footer">
        <button className={confirm ? "button danger" : "button primary"} disabled={pending || saved}>
          {pending && <span className="loading-spinner" aria-hidden="true" />}{pending ? "Procesando…" : label}
        </button>
        {saveDraft && <button className="button" type="submit" name="productDraft" value="1" disabled={pending || saved}>Guardar borrador</button>}
        {state.error && <span role="alert" className="form-error">{state.error}</span>}
        {state.success && <span role="status" className="form-success">{state.success}</span>}
      </div>
    </form>
    <dialog ref={success} className="confirm-dialog save-success" aria-labelledby={successTitle} onClose={() => {
      const href = successHref ?? state.redirectTo;
      if (state.success && href) router.replace(href, { scroll: false });
    }}>
      <CircleCheck size={38} aria-hidden="true" />
      <h2 id={successTitle}>{state.success}</h2>
      <p>La información ya está guardada.</p>
      <button type="button" className="button primary" autoFocus onClick={() => success.current?.close()}>{successHref ? "Volver al listado" : "Continuar"}</button>
    </dialog>
    {confirm && <ConfirmDialog dialog={dialog} title={confirm} label={label} onConfirm={() => {
      const values = confirmation.current;
      confirmation.current = null;
      if (values) startTransition(() => submit(values));
    }} />}</>
  );
}
