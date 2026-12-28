import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { ToastProvider } from "@/components/toasts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Projects", template: "%s · Projects" },
  description: "Task boards for KONU, DraperU and Landplan.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body className="min-h-dvh font-sans">
        <a href="#main" className="sr-only z-[80] rounded-control bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          Skip to content
        </a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
