import { sql } from "./db";
import { latestBalances, type LatestBalance } from "./bankData";
import { eurCents, formatDate } from "./money";
import { notify } from "./notify";

// Prepared transfers. fimo never sends money by itself: PSD2 requires your approval, and the
// FinTS library has no transfer support. When a trigger fires the transfer becomes "ready",
// you get notified and approve it in your banking app, e.g. by scanning the GiroCode.

export type TransferStatus = "scheduled" | "ready" | "done" | "cancelled";

export type Transfer = {
  id: string;
  invoiceId: string | null;
  bank: string;
  fromIban: string | null;
  recipientName: string;
  recipientIban: string;
  recipientBic: string | null;
  amountCents: number;
  reference: string;
  triggerType: "date" | "balance";
  executeOn: string | null;
  balanceThresholdCents: number | null;
  status: TransferStatus;
  triggeredAt: string | null;
  triggeredBalanceCents: number | null;
  createdAt: string;
};

export type NewTransfer = Omit<Transfer, "id" | "status" | "triggeredAt" | "triggeredBalanceCents" | "createdAt">;

const map = (r: Record<string, any>): Transfer => ({
  id: r.id, invoiceId: r.invoice_id, bank: r.bank, fromIban: r.from_iban, recipientName: r.recipient_name,
  recipientIban: r.recipient_iban, recipientBic: r.recipient_bic, amountCents: Number(r.amount_cents), reference: r.reference,
  triggerType: r.trigger_type, executeOn: r.execute_on, balanceThresholdCents: r.balance_threshold_cents === null ? null : Number(r.balance_threshold_cents),
  status: r.status, triggeredAt: r.triggered_at ? new Date(r.triggered_at).toISOString() : null,
  triggeredBalanceCents: r.triggered_balance_cents === null ? null : Number(r.triggered_balance_cents),
  createdAt: new Date(r.created_at).toISOString(),
});

const columns = sql`id, invoice_id, bank, from_iban, recipient_name, recipient_iban, recipient_bic, amount_cents, reference,
  trigger_type, to_char(execute_on,'YYYY-MM-DD') AS execute_on, balance_threshold_cents, status, triggered_at,
  triggered_balance_cents, created_at`;

export async function listTransfers(): Promise<Transfer[]> {
  const rows = await sql`SELECT ${columns} FROM transfers
    ORDER BY CASE status WHEN 'ready' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, execute_on NULLS LAST, created_at DESC`;
  return rows.map(map);
}

export async function getTransfer(id: string): Promise<Transfer | null> {
  const [r] = await sql`SELECT ${columns} FROM transfers WHERE id = ${id}`;
  return r ? map(r) : null;
}

export async function createTransfer(t: NewTransfer): Promise<string> {
  const [r] = await sql`INSERT INTO transfers (invoice_id, bank, from_iban, recipient_name, recipient_iban, recipient_bic, amount_cents,
      reference, trigger_type, execute_on, balance_threshold_cents)
    VALUES (${t.invoiceId}, ${t.bank}, ${t.fromIban}, ${t.recipientName}, ${t.recipientIban}, ${t.recipientBic}, ${t.amountCents},
      ${t.reference}, ${t.triggerType}, ${t.triggerType === "date" ? t.executeOn : null},
      ${t.triggerType === "balance" ? t.balanceThresholdCents : null})
    RETURNING id`;
  return r.id;
}

export async function setTransferStatus(id: string, status: "done" | "cancelled" | "scheduled") {
  await sql`UPDATE transfers SET status = ${status}, done_at = ${status === "done" ? new Date().toISOString() : null},
    triggered_at = CASE WHEN ${status} = 'scheduled' THEN NULL ELSE triggered_at END WHERE id = ${id}`;
  if (status === "done") {
    await sql`UPDATE invoices SET status = 'paid', paid_at = now(), needs_review = false
              WHERE id = (SELECT invoice_id FROM transfers WHERE id = ${id})`;
  }
}

// The balance a balance trigger watches: the chosen account, or the bank's first known account.
export function watchedBalance(t: Pick<Transfer, "bank" | "fromIban">, balances: LatestBalance[]): LatestBalance | undefined {
  const ofBank = balances.filter((b) => b.bank === t.bank);
  return t.fromIban ? ofBank.find((b) => b.iban === t.fromIban) : ofBank[0];
}

export type Fired = { id: string; balanceCents: number | null; reason: string };

// `revealBalance: false` (balances that only passed through, from a device that keeps its bank data)
// leaves the balance out of the stored transfer and of the notification text.
export function evaluateTriggers(transfers: Transfer[], balances: LatestBalance[], today: string, revealBalance = true): Fired[] {
  const fired: Fired[] = [];
  for (const t of transfers) {
    if (t.status !== "scheduled") continue;
    if (t.triggerType === "date" && t.executeOn && t.executeOn <= today) {
      fired.push({ id: t.id, balanceCents: null, reason: `Scheduled for ${formatDate(t.executeOn)}` });
    }
    if (t.triggerType === "balance" && t.balanceThresholdCents !== null) {
      const b = watchedBalance(t, balances);
      if (b && b.balanceCents >= t.balanceThresholdCents) {
        fired.push(revealBalance
          ? { id: t.id, balanceCents: b.balanceCents, reason: `Balance ${eurCents(b.balanceCents)} reached ${eurCents(t.balanceThresholdCents)}` }
          : { id: t.id, balanceCents: null, reason: `Balance reached ${eurCents(t.balanceThresholdCents)}` });
      }
    }
  }
  return fired;
}

// Checks all scheduled transfers against today's date and the latest balances; notifies for each one that fires.
// `passedBalances`: balances of a fetch that were not stored (see bankRequest.ts); they are used for
// this check only, and only together with the stored ones of other banks.
export async function runTriggers(today = new Date().toISOString().slice(0, 10), passedBalances?: LatestBalance[]): Promise<number> {
  const scheduled = (await sql`SELECT ${columns} FROM transfers WHERE status = 'scheduled'`).map(map);
  if (!scheduled.length) return 0;
  const fired = passedBalances
    ? evaluateTriggers(scheduled.filter((t) => t.triggerType === "balance" && passedBalances.some((b) => b.bank === t.bank)), passedBalances, today, false)
    : evaluateTriggers(scheduled, await latestBalances(), today);
  for (const f of fired) {
    // The status condition makes this idempotent if two jobs run at once.
    const [r] = await sql`UPDATE transfers SET status = 'ready', triggered_at = now(), triggered_balance_cents = ${f.balanceCents}
                          WHERE id = ${f.id} AND status = 'scheduled' RETURNING recipient_name, amount_cents`;
    if (!r) continue;
    await notify({
      kind: "transfer_ready",
      title: `Transfer ready: ${eurCents(Number(r.amount_cents))} to ${r.recipient_name}`,
      body: `${f.reason}. Approve it in your banking app.`,
      url: `/transfers/${f.id}`,
    });
  }
  return fired.length;
}
