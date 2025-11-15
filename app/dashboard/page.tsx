import { redirect } from "next/navigation";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth";

export default async function DashboardRedirectPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/signup?error=missing_profile");
  }

  if (profile.role === "developer") {
    redirect("/dashboard/developer");
  }

  redirect("/dashboard/client");
}

