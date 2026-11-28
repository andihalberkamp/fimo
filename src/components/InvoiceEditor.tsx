"use client";
import { useActionState } from "react";
import { InvoiceFields, type InvoiceDefaults } from "./InvoiceFields";

type State = { error?: string; saved?: boolean } | undefined;

export default function InvoiceEditor({ action, defaults, needsReview }: {
  action: (prev: State, f: FormData) => Promise<State>; defaults: InvoiceDefaults; needsReview: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="card stack" style={{ gap: 16 }}>
      {needsReview && <p className="alert amber">Imported automatically. Check every field against the document, then confirm.</p>}
      <InvoiceFields d={defaults} />
      {state?.error && <p className="alert danger" role="alert">{state.error}</p>}
      {state?.saved && <p className="alert ok" role="status">Saved.</p>}
      <div className="row"><button className="btn" disabled={pending}>{pending ? "Saving…" : needsReview ? "Confirm invoice" : "Save changes"}</button></div>
    </form>
  );
}
