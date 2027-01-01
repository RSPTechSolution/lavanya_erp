import type { Metadata } from "next";
import { Onest, Sora, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import { getLang } from "@/i18n/server";
import { LangProvider } from "@/i18n/client";
import { getTheme } from "@/lib/theme";
import "./globals.css";
import "./theme-aurora.css";

const onest = Onest({ subsets: ["latin"], variable: "--font-onest" });
// Aurora Forge headings and numbers. Bundled at build like Onest, fetched by the page only when the theme uses them.
const sora = Sora({ subsets: ["latin"], variable: "--font-sora", preload: false });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jbm", preload: false });
// Hindi and Punjabi letters come from the fonts bundled in the repo: nothing loads from the internet.
const deva = localFont({
  src: [
    { path: "../../assets/fonts/NotoSansDevanagari-Regular.ttf", weight: "400" },
    { path: "../../assets/fonts/NotoSansDevanagari-Bold.ttf", weight: "700" },
  ],
  variable: "--font-deva",
  display: "swap",
});
const guru = localFont({
  src: [
    { path: "../../assets/fonts/NotoSansGurmukhi-Regular.ttf", weight: "400" },
    { path: "../../assets/fonts/NotoSansGurmukhi-Bold.ttf", weight: "700" },
  ],
  variable: "--font-guru",
  display: "swap",
});

export const metadata: Metadata = { title: "Lavanya Payroll", description: "Payroll for Lavanya International" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [lang, theme] = await Promise.all([getLang(), getTheme()]);
  return (
    <html lang={lang} data-theme={theme} className={`${onest.variable} ${sora.variable} ${mono.variable} ${deva.variable} ${guru.variable}`}>
      <body>
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
