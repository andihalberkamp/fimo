import NewTransfer, { type Query } from "./NewTransfer";

export const dynamic = "force-dynamic";
export const metadata = { title: "New transfer" };

// Opened directly (reload, shared link) the form is a full page; links inside the app open it
// in the right-hand overlay instead (see app/@drawer).
export default async function NewTransferPage({ searchParams }: { searchParams: Promise<Query> }) {
  return <NewTransfer query={await searchParams} />;
}
