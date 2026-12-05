import { cleanDeviceName, isValidChallenge } from "@/lib/apiAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect app" };

const isValidState = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(s);

// Opened by the native app in a system browser sheet. Requires the normal web sign-in (middleware).
export default async function ConnectApp({ searchParams }: {
  searchParams: Promise<{ challenge?: string; state?: string; device?: string }>;
}) {
  const { challenge, state, device } = await searchParams;
  const valid = isValidChallenge(challenge) && isValidState(state);
  const name = cleanDeviceName(device);

  return (
    <div style={{ maxWidth: 520, margin: "8vh auto 0" }}>
      <section className="card stack" style={{ gap: 16 }}>
        <p className="eyebrow">fimo app</p>
        {valid ? (
          <>
            <h1 style={{ margin: 0 }}>Connect “{name}”?</h1>
            <p className="muted" style={{ margin: 0 }}>
              The app gets the same access as this web app: invoices, transfers, balances and bank fetches.
              Bank PINs are still entered per fetch. You can disconnect the device any time in Settings.
            </p>
            <form method="post" action="/app/connect/approve" className="row">
              <input type="hidden" name="challenge" value={challenge} />
              <input type="hidden" name="state" value={state} />
              <input type="hidden" name="device" value={name} />
              <button className="btn" name="decision" value="allow">Connect</button>
              <button className="btn secondary" name="decision" value="deny">Cancel</button>
            </form>
          </>
        ) : (
          <>
            <h1 style={{ margin: 0 }}>Invalid link</h1>
            <p className="muted" style={{ margin: 0 }}>Start the sign-in again from the fimo app.</p>
          </>
        )}
      </section>
    </div>
  );
}
