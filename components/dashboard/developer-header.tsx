"use client";

import { useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { LogoutButton } from "@/components/dashboard/logout-button";

type DeveloperHeaderProps = {
  displayName: string;
  email: string | null;
  role: string;
};

export const DeveloperHeader = ({
  displayName,
  email,
  role,
}: DeveloperHeaderProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams?.get("q") ?? "");
  const [isRefreshing, startRefresh] = useTransition();

  const identityLabel = useMemo(() => {
    if (displayName && displayName.trim().length > 0) {
      return displayName;
    }
    return email ?? "Developer";
  }, [displayName, email]);

  const onSubmitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams(searchParams?.toString());
    if (query.trim().length > 0) {
      params.set("q", query.trim());
    } else {
      params.delete("q");
    }
    const queryString = params.toString();
    router.push(queryString ? `${pathname}?${queryString}` : pathname);
  };

  const handleRefresh = () => {
    startRefresh(() => {
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4 border-b border-border/60 bg-background/70 p-4 backdrop-blur md:flex-row md:items-center md:justify-between md:px-8 md:py-5">
      <div>
        <p className="text-xs uppercase text-muted-foreground">Next Scale Voice</p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Developer dashboard
        </h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {role}: <span className="font-medium text-foreground">{identityLabel}</span>
        </p>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <form
          className="flex w-full items-center gap-2 rounded-full border border-border/60 bg-background px-3 py-1.5 shadow-sm md:min-w-[300px]"
          onSubmit={onSubmitSearch}
        >
          <Search className="size-4 text-muted-foreground" />
          <Input
            className="border-none bg-transparent text-sm focus-visible:ring-0"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search agents, clients, tools…"
            value={query}
          />
        </form>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            onClick={handleRefresh}
            size="sm"
            type="button"
            variant="outline"
            disabled={isRefreshing}
          >
            <RefreshCw className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Refreshing" : "Refresh"}
          </Button>
          <ThemeToggle />
          <LogoutButton size="sm" />
        </div>
      </div>
    </div>
  );
};


