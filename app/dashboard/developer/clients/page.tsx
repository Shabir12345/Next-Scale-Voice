import { redirect } from "next/navigation";
import { ClientsManagement } from "./_components/clients-management";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { selectClientRoster } from "@/lib/supabase";

export default async function DeveloperClientsPage() {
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

  const roster = await selectClientRoster(supabase);

  if (roster.error) {
    console.error("[developer/clients] failed to load clients", roster.error);
  }

  return <ClientsManagement initialClients={roster.clients ?? []} />;
}


