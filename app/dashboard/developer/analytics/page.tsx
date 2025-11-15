import { redirect } from "next/navigation";
import { AnalyticsDashboardClient } from "./analytics-dashboard-client";
import { DeveloperAnalyticsDemo } from "@/components/dashboard/developer-analytics-demo";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export default async function DeveloperAnalyticsPage() {
  if (!env.SUPABASE_CONFIGURED) {
    return <DeveloperAnalyticsDemo />;
  }

  const supabase = await getSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    redirect("/dashboard/client");
  }

  return <AnalyticsDashboardClient />;
}


