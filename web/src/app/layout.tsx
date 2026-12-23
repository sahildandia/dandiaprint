import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";

export const metadata: Metadata = {
  title: "SahilPrint — Scan, upload, print",
  description: "Print from any local shop. Scan the QR, upload a PDF, pay online and collect your printout.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen overflow-x-hidden antialiased">
        <Nav />
        <main>{children}</main>
      </body>
    </html>
  );
}
