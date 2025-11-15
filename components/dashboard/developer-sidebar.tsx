"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { developerNavItems } from "./developer-nav-items";

type DeveloperSidebarNavProps = {
  onLinkClick?: () => void;
};

export const DeveloperSidebarNav = ({ onLinkClick }: DeveloperSidebarNavProps) => {
  const pathname = usePathname();

  return (
    <aside className="hidden w-64 flex-col border-r border-border/60 bg-background/70 p-6 shadow-sm lg:flex">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LayoutDashboard className="size-5" />
        </div>
        <div>
          <p className="text-xs uppercase text-muted-foreground">Workspace</p>
          <p className="text-base font-semibold text-foreground">Developer</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {developerNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard/developer" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onLinkClick}
              className={cn(
                "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors",
                isActive
                  ? "bg-gray-200 text-foreground dark:bg-gray-800"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
};


