import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Fraunces, IBM_Plex_Mono, Inter } from "next/font/google";
import { cookies } from "next/headers";
import AppShell from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-display", display: "swap", style: ["normal", "italic"], axes: ["opsz"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "fimo – Financial Monitoring", template: "%s · fimo" },
  description: "Invoices, transfers and bank accounts in one place.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "fimo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FFFFFF",
};

export default async function RootLayout({ children, drawer }: { children: ReactNode; drawer: ReactNode }) {
  const ui = (await cookies()).get("fimo-ui")?.value === "large" ? "large" : "standard";
  return (
    <html lang="en" data-ui={ui} className={`${inter.variable} ${fraunces.variable} ${mono.variable}`}>
      <body><AppShell>{children}</AppShell>{drawer}</body>
    </html>
  );
}
