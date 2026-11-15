import { getStats } from "@/lib/invoices";

export const dynamic = "force-dynamic";
const eur = (n: number) => n.toLocaleString("en-IE", { style: "currency", currency: "EUR" });

export default async function Dashboard() {
  const s = await getStats();
  const kpis = [
    { label: "Open invoices", value: eur(s.open), accent: true },
    { label: "Due within 7 days", value: String(s.dueSoon) },
    { label: "Paid this month", value: eur(s.paid) },
    { label: "Total balance", value: "coming soon (bank link)" },
  ];
  return (
    <main>
      <h1>Dashboard</h1>
      <div className="grid">
        {kpis.map((k) => (
          <div key={k.label} className={`card${k.accent ? " accent" : ""}`}>
            <small>{k.label}</small><strong>{k.value}</strong>
          </div>
        ))}
      </div>
    </main>
  );
}
