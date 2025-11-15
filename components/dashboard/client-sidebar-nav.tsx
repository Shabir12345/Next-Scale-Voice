"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Headphones,
  LayoutDashboard,
  Settings2,
} from "lucide-react";
import { cn } from "@/lib/utils";

type SidebarItem = {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
};

const navItems: SidebarItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard/client",
    icon: LayoutDashboard,
  },
  {
    label: "Interactions",
    href: "/dashboard/client/interactions",
    icon: Headphones,
  },
  {
    label: "Reports",
    href: "/dashboard/client#reports",
    icon: BarChart3,
  },
  {
    label: "Settings",
    href: "/dashboard/client#settings",
    icon: Settings2,
  },
];

const normalizeHash = (value: string | null) => {
  if (!value) {
    return "";
  }
  return value.startsWith("#") ? value : `#${value}`;
};

export const ClientSidebarNav = () => {
  const pathname = usePathname();
  const [hash, setHash] = useState<string>(() =>
    typeof window === "undefined" ? "" : normalizeHash(window.location.hash),
  );

  useEffect(() => {
    const handleHashChange = () => {
      setHash(normalizeHash(window.location.hash));
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, []);

  const activeHref = useMemo(() => {
    if (hash && hash.length > 1) {
      return hash;
    }
    return pathname;
  }, [hash, pathname]);

  const getHrefSegments = (href: string) => {
    const [path, hashFragment] = href.split("#");
    return {
      path: path || "",
      hash: normalizeHash(hashFragment ? `#${hashFragment}` : null),
    };
  };

  return (
    <nav className="space-y-1 px-3">
      {navItems.map((item) => {
        const Icon = item.icon;
        const { path, hash: itemHash } = getHrefSegments(item.href);
        const isAnchor = Boolean(itemHash);
        const isPathMatch =
          pathname === path ||
          (path &&
            path !== "/dashboard/client" &&
            pathname.startsWith(`${path}/`));
        const isActive = isAnchor ? activeHref === itemHash : isPathMatch;

        return (
          <Link
            key={item.label}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
            href={item.href}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
};


