import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { getInvoices } from "@/lib/invoices";

async function add(form: FormData) {
  "use server";
  const cents = Math.round(parseFloat(String(form.get("amount")).replace(",", ".")) * 100);
  if (!Number.isFinite(cents)) return;
  await sql`INSERT INTO invoices (sender, amount_cents, iban, reference, due)
            VALUES (${String(form.get("sender"))}, ${cents}, ${String(form.get("iban") || "") || null},
                    ${String(form.get("reference") || "") || null}, ${String(form.get("due") || "") || null})`;
  revalidatePath("/invoices"); revalidatePath("/");
}

async function markPaid(form: FormData) {
  "use server";
  await sql`UPDATE invoices SET status='paid' WHERE id=${String(form.get("id"))}`;
  revalidatePath("/invoices"); revalidatePath("/");
}

const input = { padding: 14, borderRadius: 12, border: "1px solid var(--line)", minHeight: 44 };

export const dynamic = "force-dynamic";

export default async function Invoices() {
  const invoices = await getInvoices();
  return (
    <main>
      <h1>Invoices</h1>
      <form action={add} className="card grid" style={{ marginBottom: 16 }}>
        <input name="sender" placeholder="Sender" required style={input} />
        <input name="amount" placeholder="Amount (€)" inputMode="decimal" required style={input} />
        <input name="due" type="date" style={input} />
        <input name="iban" placeholder="IBAN" style={input} />
        <input name="reference" placeholder="Reference" style={input} />
        <button className="btn">Add</button>
      </form>
      <div style={{ display: "grid", gap: 12 }}>
        {invoices.map((i) => (
          <div key={i.id} className="card" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <div><strong style={{ fontSize: "1.1rem" }}>{i.sender}</strong><small>Due {i.due ?? "–"} · {i.status}</small></div>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <b>{i.amount.toFixed(2)} €</b>
              {i.status === "open" && <form action={markPaid}><input type="hidden" name="id" value={i.id} /><button className="btn">Paid</button></form>}
            </div>
          </div>
        ))}
        {invoices.length === 0 && <p>No invoices yet.</p>}
      </div>
    </main>
  );
}
