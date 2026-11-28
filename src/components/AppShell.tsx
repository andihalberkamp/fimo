"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  IconBank, IconCamera, IconDashboard, IconInvoice, IconLogout, IconSettings, IconTransfer,
} from "./Icons";

const nav = [
  { href: "/", label: "Dashboard", Icon: IconDashboard },
  { href: "/invoices", label: "Invoices", Icon: IconInvoice },
  { href: "/transfers", label: "Transfers", Icon: IconTransfer },
  { href: "/accounts", label: "Accounts", Icon: IconBank },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
const bare = ["/login"];

function Footer() {
  return (
    <footer className="site-footer">
      <Link href="/imprint">Imprint</Link>
      <Link href="/terms">Terms</Link>
      <span>© {new Date().getFullYear()} fimo · financial monitoring</span>
    </footer>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  if (bare.includes(path)) return <>{children}<Footer /></>;
  const current = (href: string) => (isActive(path, href) ? "page" : undefined);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand" aria-label="fimo dashboard"><img src="/logo.svg" alt="fimo" /></Link>
        <nav className="nav" aria-label="Main">
          {nav.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={current(href)} title={label}><Icon /><span>{label}</span></Link>
          ))}
        </nav>
        <div className="nav nav-capture">
          <Link href="/capture" aria-current={current("/capture")} title="Capture invoice"><IconCamera /><span>Capture</span></Link>
        </div>
        <div className="nav sidebar-foot">
          <Link href="/settings" aria-current={current("/settings")} title="Settings"><IconSettings /><span>Settings</span></Link>
          <a href="/api/auth/signout" title="Sign out"><IconLogout /><span>Sign out</span></a>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <Link href="/" aria-label="fimo dashboard"><img src="/logo.svg" alt="fimo" /></Link>
          <Link href="/settings" aria-label="Settings" aria-current={current("/settings")}><IconSettings /></Link>
        </header>
        <div className="page">{children}</div>
        <Footer />
      </div>

      <nav className="tabbar" aria-label="Main">
        {nav.slice(0, 2).map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={current(href)}><Icon /><span>{label}</span></Link>
        ))}
        <Link href="/capture" className="capture" aria-current={current("/capture")} aria-label="Capture invoice">
          <i><IconCamera /></i>
        </Link>
        {nav.slice(2).map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={current(href)}><Icon /><span>{label}</span></Link>
        ))}
      </nav>
    </div>
  );
}
