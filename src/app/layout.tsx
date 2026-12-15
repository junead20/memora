import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

// Self-hosted via next/font: no external request at runtime (see Next 16 fonts guide).
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Memora — AI-Powered Organizational Memory",
  description:
    "Capture departing employees' knowledge, make it searchable, and onboard new hires with citation-backed AI answers. RAG over your own documents.",
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var t = localStorage.getItem('memora-theme');
    if (t !== 'light' && t !== 'dark') t = 'dark';
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.colorScheme = t;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-scroll-behavior keeps Next 16's snappy SPA navigation despite CSS smooth scrolling
    <html lang="en" className={inter.variable} data-scroll-behavior="smooth" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body style={{ minHeight: "100vh", position: "relative" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
