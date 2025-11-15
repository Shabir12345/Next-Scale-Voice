import {
  ActivitySquare,
  Bot,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type DeveloperNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export const developerNavItems: DeveloperNavItem[] = [
  {
    label: "Agents",
    href: "/dashboard/developer/agents",
    icon: Bot,
  },
  {
    label: "Clients",
    href: "/dashboard/developer/clients",
    icon: Users,
  },
  {
    label: "Tools",
    href: "/dashboard/developer/tools",
    icon: Wrench,
  },
  {
    label: "Analytics",
    href: "/dashboard/developer/analytics",
    icon: ActivitySquare,
  },
];

