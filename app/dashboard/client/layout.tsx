import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClientSidebarNav } from "@/components/dashboard/client-sidebar-nav";
import { LogoutButton } from "@/components/dashboard/logout-button";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth";

export default async function ClientDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();
  if (!profile) {
    redirect("/signup?error=missing_profile");
  }

  if (profile.role !== "client") {
    redirect("/dashboard");
  }

  const displayName = profile.display_name ?? user.email ?? "Client";

  return (
    <div className="min-h-screen bg-blue-50/80 text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <aside className="hidden w-72 flex-col border-r border-blue-100 bg-white/80 px-6 py-8 lg:flex">
          <div>
            <Link className="text-2xl font-semibold text-slate-900" href="/dashboard/client">
              Next Scale Voice
            </Link>
            <p className="text-sm text-slate-500">Client dashboard</p>
          </div>
          <div className="mt-8 space-y-6">
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm shadow-sm">
              <p className="text-xs uppercase text-blue-600">Signed in as client</p>
              <p className="text-lg font-semibold text-slate-900">{displayName}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <ClientSidebarNav />
          </div>
        </aside>

        <div className="flex flex-1 flex-col">
          <header className="border-b border-blue-100 bg-white/80 px-4 py-5 backdrop-blur lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.35em] text-blue-600">
                  Next Scale Voice
                </p>
                <p className="text-xl font-semibold text-slate-900">AI Voice Agent Platform</p>
                <p className="text-sm text-slate-600">
                  Signed in as client:{" "}
                  <span className="font-medium text-slate-900">{displayName}</span>
                </p>
              </div>
              <LogoutButton size="sm">Sign out</LogoutButton>
            </div>
          </header>
          <div className="border-b border-blue-100 bg-white/80 px-4 py-3 lg:hidden">
            <ClientSidebarNav />
          </div>
          <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}


