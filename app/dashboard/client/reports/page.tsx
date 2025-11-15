import { redirect } from "next/navigation";
import { ReportsClient } from "./reports-client";
import { getCurrentProfile } from "@/lib/auth";

export default async function ClientReportsPage() {
  const profile = await getCurrentProfile();

  if (!profile || profile.role !== "client") {
    redirect("/dashboard");
  }

  const displayName = profile.display_name ?? profile.email ?? "Client";

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-slate-500">
          Reports workspace
        </p>
        <h1 className="text-2xl font-semibold text-slate-900">
          Insights & exports
        </h1>
        <p className="text-sm text-slate-600">
          Review automation wins, conversation success, and download-ready PDFs
          for {displayName}.
        </p>
      </header>

      <ReportsClient clientName={displayName} />
    </div>
  );
}


