import { cache } from "react";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { demoClientProfile, demoClientSession, demoUserRecord } from "@/lib/demo/client";
import type { Database } from "@/types/database";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

const logDemoNotice = (() => {
  let logged = false;
  return () => {
    if (!logged) {
      console.warn(
        "[auth] Supabase environment variables are missing. Using demo client data for local previews.",
      );
      logged = true;
    }
  };
})();

export const getCurrentSession = cache(async () => {
  if (!env.SUPABASE_CONFIGURED) {
    logDemoNotice();
    return demoClientSession;
  }

  try {
    const supabase = await getSupabaseServerClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.error("Failed to fetch Supabase session", error.message);
      return null;
    }
    return data.session;
  } catch (error) {
    console.error(
      "Unexpected Supabase session error",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
});

export const getCurrentUser = cache(async () => {
  if (!env.SUPABASE_CONFIGURED) {
    logDemoNotice();
    return demoUserRecord;
  }
  const session = await getCurrentSession();
  return session?.user ?? null;
});

export const getCurrentProfile = cache(async (): Promise<ProfileRow | null> => {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  if (!env.SUPABASE_CONFIGURED) {
    logDemoNotice();
    return demoClientProfile;
  }

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Failed to fetch user profile", error.message);
    return null;
  }

  return data ?? null;
});

