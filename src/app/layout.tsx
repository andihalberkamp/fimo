import "./globals.css";
import type { ReactNode } from "react";
import Link from "next/link";

export const metadata = { title: "fimo – Financial Monitoring" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
      <body>
        <header><img src="/logo.svg" alt="fimo" /><nav style={{ display: "flex", gap: 8 }}><a className="btn" href="/invoices">Invoices</a><a className="btn" href="/accounts">Accounts</a></nav></header>
        {children}
        <footer><Link href="/imprint">Imprint</Link><Link href="/terms">Terms</Link><a href="/api/auth/signout">Sign out</a></footer>
      </body>
    </html>
  );
}
