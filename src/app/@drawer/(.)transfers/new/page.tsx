import Drawer from "@/components/Drawer";
import NewTransfer, { type Query } from "../../../transfers/new/NewTransfer";

export const dynamic = "force-dynamic";

// Intercepts in-app navigation to /transfers/new and shows the form in the right-hand overlay.
export default async function NewTransferDrawer({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <Drawer eyebrow="Transfers" title="Schedule a transfer">
      <NewTransfer query={await searchParams} headless />
    </Drawer>
  );
}
