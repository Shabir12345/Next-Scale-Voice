import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { LogoutButton } from "@/components/dashboard/logout-button";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/signup?error=missing_profile");
  }

  const displayName = profile.display_name ?? user.email ?? "Anonymous";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-background">
        <div className="flex w-full flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-8 lg:px-10 xl:px-14">
          <div>
            <Link className="text-lg font-semibold" href="/dashboard">
              Next Scale Voice
            </Link>
            <p className="text-sm text-muted-foreground">
              Signed in as {profile.role} · {displayName}
            </p>
          </div>
          <div className="order-3 md:order-none md:flex-1">
            <DashboardNav role={profile.role} />
          </div>
          <div className="flex items-center justify-between gap-3 md:justify-end">
            <div className="text-right text-sm leading-tight">
              <p className="font-medium">{displayName}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
            <LogoutButton size="sm" />
          </div>
        </div>
      </header>
      <main className="flex-1 bg-muted/20">
        <div className="w-full px-4 py-8 md:px-8 lg:px-10 xl:px-14">{children}</div>
      </main>
    </div>
  );
}

