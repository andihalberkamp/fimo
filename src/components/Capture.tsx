"use client";
import jsQR from "jsqr";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { parseEpc } from "@/lib/epc";
import { IconCamera, IconInvoice } from "./Icons";
import { InvoiceFields, type InvoiceDefaults } from "./InvoiceFields";

type Extracted = {
  isInvoice: boolean; alreadyPaid: boolean; sender: string; amountCents: number | null; iban: string | null; bic: string | null;
  reference: string | null; invoiceNumber: string | null; invoiceDate: string | null; dueDate: string | null; category: string;
};

const MAX_EDGE = 2000; // px; keeps photos well below the 4 MB upload limit
const toInput = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// Downscales a photo to JPEG and looks for an EPC QR code ("GiroCode") on the way.
async function preparePhoto(file: File): Promise<{ blob: Blob; qr: string | null }> {
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const qr = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Image conversion failed."))), "image/jpeg", 0.85));
  return { blob, qr };
}

export default function Capture({ aiEnabled }: { aiEnabled: boolean }) {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState("invoice.jpg");
  const [preview, setPreview] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [defaults, setDefaults] = useState<InvoiceDefaults | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<"photo" | "manual">("manual");

  function fill(d: InvoiceDefaults, note: string) {
    setDefaults(d); setFormKey((k) => k + 1); setStatus(note);
  }

  async function readWithAi(blob: Blob, name: string) {
    if (!aiEnabled) { setStatus("Automatic reading is not configured; please fill in the fields."); return; }
    setBusy(true); setStatus("Reading the invoice…");
    try {
      const body = new FormData();
      body.append("file", blob, name);
      const r = await fetch("/api/extract", { method: "POST", body });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Reading failed.");
      const x = j as Extracted;
      fill({
        sender: x.sender, amount: toInput(x.amountCents), iban: x.iban, bic: x.bic, reference: x.reference ?? x.invoiceNumber,
        invoiceNumber: x.invoiceNumber, invoiceDate: x.invoiceDate, due: x.dueDate, category: x.category,
      }, !x.isInvoice ? "This does not look like an invoice. Check the fields." :
        x.alreadyPaid ? "The document says it is already paid. Check the fields." : "Read automatically. Please check every field.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reading failed."); fill(defaults ?? {}, "");
    } finally { setBusy(false); }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(""); setStatus(""); setSource("photo");
    try {
      if (f.type === "application/pdf") {
        if (f.size > 4 * 1024 * 1024) throw new Error("The PDF is larger than 4 MB.");
        setFile(f); setFileName(f.name); setIsPdf(true); setPreview(null);
        await readWithAi(f, f.name);
        return;
      }
      if (!f.type.startsWith("image/")) throw new Error("Choose a photo or a PDF.");
      setBusy(true); setStatus("Preparing photo…");
      const { blob, qr } = await preparePhoto(f);
      setFile(blob); setFileName(f.name.replace(/\.\w+$/, "") + ".jpg"); setIsPdf(false);
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
      const epc = qr ? parseEpc(qr) : null;
      setBusy(false);
      if (epc) {
        fill({ sender: epc.name, amount: epc.amount === null ? "" : epc.amount.toFixed(2).replace(".", ","), iban: epc.iban, bic: epc.bic, reference: epc.reference },
          "GiroCode found: payment data taken from the QR code.");
      } else {
        await readWithAi(blob, "invoice.jpg");
      }
    } catch (e) {
      setBusy(false); setError(e instanceof Error ? e.message : "The file could not be processed.");
    }
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const body = new FormData(e.currentTarget);
      body.append("source", source);
      if (file) body.append("file", file, fileName);
      const r = await fetch("/api/invoices", { method: "POST", body });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Saving failed.");
      router.push(`/invoices/${j.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saving failed."); setBusy(false);
    }
  }

  const hidden = { display: "none" } as const;
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))", alignItems: "start" }}>
      <div className="stack">
        <input ref={camera} type="file" accept="image/*" capture="environment" style={hidden} onChange={(e) => onFile(e.target.files?.[0])} />
        <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={hidden} onChange={(e) => onFile(e.target.files?.[0])} />
        {preview ? (
          <img src={preview} alt="Captured invoice" className="preview" style={{ width: "100%", objectFit: "contain", background: "var(--surface)" }} />
        ) : isPdf && file ? (
          <div className="card flat row"><IconInvoice /><span>{fileName}</span></div>
        ) : (
          <button type="button" className="dropzone" onClick={() => camera.current?.click()} disabled={busy}>
            <span style={{ display: "grid", placeItems: "center", width: 64, height: 64, borderRadius: 20, background: "var(--black)", color: "var(--amber)" }}><IconCamera width={30} height={30} /></span>
            <b>Take a photo of an invoice</b>
            <span className="muted">GiroCodes are read on your device; everything else is read{aiEnabled ? " with AI" : " by you"}.</span>
          </button>
        )}
        <div className="row">
          <button type="button" className="btn dark" onClick={() => camera.current?.click()} disabled={busy}><IconCamera /> {preview ? "Retake" : "Camera"}</button>
          <button type="button" className="btn secondary" onClick={() => upload.current?.click()} disabled={busy}>Upload PDF or image</button>
          {!defaults && <button type="button" className="btn ghost" onClick={() => fill({}, "")}>Enter manually</button>}
          {file && aiEnabled && defaults && <button type="button" className="btn ghost" onClick={() => readWithAi(file, fileName)} disabled={busy}>Read again with AI</button>}
        </div>
        {status && <p className="alert" role="status">{busy && "⏳ "}{status}</p>}
        {error && <p className="alert danger" role="alert">{error}</p>}
      </div>

      {defaults && (
        <form key={formKey} onSubmit={save} className="card stack" style={{ gap: 16 }}>
          <h2>Invoice details</h2>
          <InvoiceFields d={defaults} />
          <div className="row"><button className="btn" disabled={busy}>{busy ? "Working…" : "Save invoice"}</button></div>
        </form>
      )}
    </div>
  );
}
