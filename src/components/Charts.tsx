import { eurCents } from "@/lib/money";
import type { CategorySpend, MonthSpend } from "@/lib/dashboard";

// Single-series magnitude charts: black marks, the current month in accessible amber.
// Every mark has a hover/focus tooltip, and each chart has a table view.

export function MonthlySpendChart({ data }: { data: MonthSpend[] }) {
  const max = Math.max(1, ...data.map((d) => d.spendCents));
  const current = data.at(-1)?.month;
  return (
    <figure style={{ margin: 0 }}>
      <div className="bars" role="img" aria-label="Spending per month, last six months">
        {data.map((d) => (
          <div key={d.month} className={`bar${d.month === current ? " current" : ""}`}>
            <span className="val">{d.month === current || d.spendCents === max ? eurCents(d.spendCents).replace(/,\d\d\s/, " ") : " "}</span>
            <div className="bar-track tip" tabIndex={0}
              data-tip={`${d.label}: ${eurCents(d.spendCents)} spent · ${eurCents(d.incomeCents)} received`}>
              <div className="bar-fill" style={{ height: `${(d.spendCents / max) * 100}%` }} />
            </div>
            <span>{d.label}</span>
          </div>
        ))}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table className="table">
          <thead><tr><th>Month</th><th>Spent</th><th>Received</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.month}><td>{d.month}</td><td>{eurCents(d.spendCents)}</td><td>{eurCents(d.incomeCents)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

export function CategoryChart({ data }: { data: CategorySpend[] }) {
  const max = Math.max(1, ...data.map((d) => d.spendCents));
  const shown = data.slice(0, 7);
  const rest = data.slice(7);
  const rows = rest.length
    ? [...shown, { category: "Other categories", spendCents: rest.reduce((s, d) => s + d.spendCents, 0), count: rest.reduce((s, d) => s + d.count, 0) }]
    : shown;
  return (
    <div className="stack" style={{ gap: 6 }}>
      {rows.map((d) => (
        <div key={d.category} className="hbar tip" tabIndex={0} data-tip={`${d.category}: ${eurCents(d.spendCents)} in ${d.count} payments`}>
          <span>{d.category}</span>
          <div className="hbar-track"><div className="hbar-fill" style={{ width: `${Math.max(2, (d.spendCents / max) * 100)}%` }} /></div>
          <span className="amount">{eurCents(d.spendCents)}</span>
        </div>
      ))}
    </div>
  );
}
