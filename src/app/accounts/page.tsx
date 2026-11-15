import AccountFetch from "@/components/AccountFetch";

export default function Accounts() {
  return (
    <main>
      <h1>Accounts</h1>
      <p>The PIN is only used for this request and is never stored.</p>
      <AccountFetch />
    </main>
  );
}
