import type { Metadata } from "next";
import "@fontsource-variable/archivo";
import "@fontsource-variable/spline-sans-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Velocyn Ledger",
  description: "Shared expense ledger and settlement board for the Velocyn Solutions team.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
