"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  IconBank, IconCamera, IconDashboard, IconInvoice, IconLogout, IconSettings, IconTransfer,
} from "./Icons";
import Logo from "./Logo";
import UiModeToggle from "./UiModeToggle";

const nav = [
  { href: "/", label: "Overview", num: "I", Icon: IconDashboard },
  { href: "/invoices", label: "Invoices", num: "II", Icon: IconInvoice },
  { href: "/transfers", label: "Transfers", num: "III", Icon: IconTransfer },
  { href: "/accounts", label: "Accounts", num: "IV", Icon: IconBank },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
const bare = ["/login"];

function Footer() {
  return (
    <footer className="site-footer">
      <Logo className="colophon" size={30} />
      <nav aria-label="Legal"><Link href="/imprint">Imprint</Link><Link href="/terms">Terms</Link></nav>
      <span>© {new Date().getFullYear()} · Financial monitoring</span>
    </footer>
  );
}

// The capture button: a round seal with its label set on a circle around the camera.
function Seal({ id, current }: { id: string; current?: "page" }) {
  return (
    <Link href="/capture" className="seal" aria-current={current} aria-label="Capture invoice" title="Capture invoice">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><path id={id} d="M50 50 m-37 0 a37 37 0 1 1 74 0 a37 37 0 1 1 -74 0" /></defs>
        <text><textPath href={`#${id}`} textLength="230" lengthAdjust="spacing">CAPTURE · INVOICE · CAPTURE · INVOICE ·</textPath></text>
      </svg>
      <i><IconCamera /></i>
    </Link>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  if (bare.includes(path)) return <>{children}<Footer /></>;
  const current = (href: string) => (isActive(path, href) ? "page" : undefined);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="shell">
      <header className="masthead">
        <div className="masthead-band">
          <span suppressHydrationWarning>{today}</span>
          <span className="masthead-tools">
            <UiModeToggle />
            <Link href="/settings" aria-current={current("/settings")}><IconSettings /><span>Settings</span></Link>
            <a href="/api/auth/signout"><IconLogout /><span>Sign out</span></a>
          </span>
        </div>
        <div className="masthead-main">
          <Link href="/" className="wordmark" aria-label="fimo overview"><Logo size={50} /></Link>
          <nav className="nav" aria-label="Main">
            {nav.map(({ href, label, num }) => (
              <Link key={href} href={href} aria-current={current(href)}><small>{num}.</small>{label}</Link>
            ))}
          </nav>
          <Seal id="seal-head" current={current("/capture")} />
        </div>
      </header>

      <main className="page">{children}</main>
      <Footer />

      <nav className="tabbar" aria-label="Main">
        {nav.slice(0, 2).map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={current(href)}><Icon /><span>{label}</span></Link>
        ))}
        <Seal id="seal-dock" current={current("/capture")} />
        {nav.slice(2).map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={current(href)}><Icon /><span>{label}</span></Link>
        ))}
      </nav>
    </div>
  );
}
