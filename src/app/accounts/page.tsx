import AccountFetch from "@/components/AccountFetch";

export default function Accounts() {
  return (
    <main>
      <h1>Accounts</h1>
      <p>The PIN is only used for this fetch and is never stored. While a TAN or app approval is pending, it stays in this browser tab&apos;s memory and is sent with each step.</p>
      <AccountFetch />
    </main>
  );
}
