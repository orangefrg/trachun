import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trachun — Fiscal QR to Zenmoney",
  description: "Parse Serbian fiscal receipts and send to Zenmoney",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
