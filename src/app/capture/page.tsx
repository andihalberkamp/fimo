import Capture from "@/components/Capture";
import { extractionConfigured } from "@/lib/extract";

export const metadata = { title: "Capture invoice" };
export const dynamic = "force-dynamic";

export default function CapturePage() {
  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Capture</p><h1>Add an invoice</h1><p>Photograph a paper invoice or its QR code, upload a PDF, or type it in.</p></div>
      </div>
      <Capture aiEnabled={extractionConfigured()} />
    </>
  );
}
