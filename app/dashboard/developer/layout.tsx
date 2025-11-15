import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeveloperSidebarNav } from "@/components/dashboard/developer-sidebar";
import { developerNavItems } from "@/components/dashboard/developer-nav-items";
import { DeveloperHeader } from "@/components/dashboard/developer-header";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

const mobileNavClasses =
  "flex items-center gap-2 rounded-full border border-border/50 px-4 py-2 text-sm font-medium";

export default async function DeveloperLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();

  if (!profile || profile.role !== "developer") {
    redirect("/dashboard/client");
  }

  const displayName = profile.display_name ?? user.email ?? "Developer";

  return (
    <div className="min-h-screen bg-muted/20 text-foreground">
      <div className="flex min-h-screen">
        <DeveloperSidebarNav />
        <div className="flex flex-1 flex-col">
          <DeveloperHeader
            displayName={displayName}
            email={user.email ?? null}
            role={profile.role}
          />

          <div className="border-b border-border/60 bg-background/80 px-4 py-3 shadow-sm lg:hidden">
            <div className="flex flex-wrap items-center gap-3">
              {developerNavItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(mobileNavClasses, "bg-muted/30 text-muted-foreground hover:text-foreground")}
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <main className="flex-1 overflow-x-hidden bg-muted/30">
            <div className="w-full px-4 py-6 md:px-8 lg:px-12 xl:px-16">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}


