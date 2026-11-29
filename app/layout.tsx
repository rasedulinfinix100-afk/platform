import type { Metadata } from "next";
import "./globals.css";
import "@/components/currency-system.css";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { LanguageProvider } from "@/components/LanguageProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { CurrencyProvider } from "@/components/CurrencyProvider";
export const metadata: Metadata = { title: "Lotto", description: "Lottery information and account portal" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><LanguageProvider><AuthProvider><CurrencyProvider><LoadingOverlay />{children}</CurrencyProvider></AuthProvider></LanguageProvider></body></html>; }
