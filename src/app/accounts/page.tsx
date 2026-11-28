import AccountFetch from "@/components/AccountFetch";
import { latestBalances, listCredentials } from "@/lib/bankData";
import { encryptionConfigured } from "@/lib/crypto";
import { eurCents, formatDate } from "@/lib/money";
import { safeLoad } from "@/lib/safe";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accounts" };

export default async function Accounts() {
  const { data } = await safeLoad(async () => ({ balances: await latestBalances(), creds: await listCredentials() }), { balances: [], creds: [] });
  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Accounts</p><h1>Bank accounts</h1>
          <p>Read-only access via FinTS. Your PIN is used for this fetch and only stored if you opt in below.</p></div>
      </div>
      {data.balances.length > 0 && (
        <div className="grid" style={{ marginBottom: 24 }}>
          {data.balances.map((b) => (
            <div key={`${b.bank}${b.iban}`} className="card kpi">
              <small>{b.bank} · {b.label ?? b.iban}</small>
              <strong>{eurCents(b.balanceCents, b.currency)}</strong>
              <span className="hint">as of {formatDate(b.takenAt)}</span>
            </div>
          ))}
        </div>
      )}
      <AccountFetch storedBanks={data.creds.filter((c) => c.enabled).map((c) => c.bank)} encryption={encryptionConfigured()} />
    </>
  );
}
