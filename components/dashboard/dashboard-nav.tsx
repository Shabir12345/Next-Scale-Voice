'use client';
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type DashboardNavProps = {
  role: "developer" | "client";
  items?: Array<{
    label: string;
    href: string;
  }>;
};

const DEFAULT_ITEMS: Record<"developer" | "client", Array<{ label: string; href: string }>> = {
  developer: [
    { label: "Agents", href: "/dashboard/developer/agents" },
    { label: "Clients", href: "/dashboard/developer/clients" },
    { label: "Tools", href: "/dashboard/developer/tools" },
    { label: "Analytics", href: "/dashboard/developer/analytics" },
  ],
  client: [
    { label: "Overview", href: "/dashboard/client" },
    { label: "Voice chat", href: "/dashboard/client/voice" },
    { label: "Interaction log", href: "/dashboard/client/logs" },
  ],
};

export const DashboardNav = ({ role, items }: DashboardNavProps) => {
  const pathname = usePathname();
  const navItems = items ?? DEFAULT_ITEMS[role] ?? [];

  return (
    <nav className="flex items-center gap-1 overflow-x-auto">
      {navItems.map((item) => {
        const isActive =
          pathname === item.href || (item.href !== "/dashboard/client" && pathname.startsWith(item.href));

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
};

