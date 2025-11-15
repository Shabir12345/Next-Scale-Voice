import type { Session } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SupabaseProvider, ToastProvider } from "@/components/providers";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { env } from "@/lib/env";
import { demoClientSession } from "@/lib/demo/client";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Next Scale Voice",
  description:
    "Create and manage customizable AI voice agents powered by local LLM pipelines and Supabase dashboards.",
  metadataBase: new URL("https://next-scale-voice.local"),
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let session: Session | null = env.SUPABASE_CONFIGURED ? null : demoClientSession;

  if (env.SUPABASE_CONFIGURED) {
    const supabase = await getSupabaseServerClient();
    const {
      data: { session: resolvedSession },
    } = await supabase.auth.getSession();
    session = resolvedSession ?? null;
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={cn(
          "min-h-screen bg-background font-sans text-foreground antialiased",
          geistSans.variable,
          geistMono.variable,
        )}
      >
        <SupabaseProvider initialSession={session}>
          <ToastProvider>{children}</ToastProvider>
        </SupabaseProvider>
      </body>
    </html>
  );
}
