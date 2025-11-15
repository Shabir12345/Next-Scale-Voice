import { redirect } from "next/navigation";

export default function DeveloperDashboardIndex() {
  redirect("/dashboard/developer/agents");
}

