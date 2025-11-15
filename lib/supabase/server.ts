import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { env } from "@/lib/env";
import type { Database } from "@/types/database";

export const getSupabaseServerClient = async (): Promise<SupabaseClient<Database>> => {
  const cookieStore = await cookies();
  const headerList = await headers();

  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      get(name) {
        return cookieStore.get(name)?.value;
      },
      set(name, value, options) {
        try {
          cookieStore.set({
            name,
            value,
            ...options,
          });
        } catch {
          // Ignored – Next.js only allows mutating cookies within Route Handlers or Server Actions.
          // When called outside those contexts we fall back to middleware refreshing the session.
        }
      },
      remove(name, options) {
        try {
          cookieStore.delete({
            name,
            ...options,
          });
        } catch {
          // Same restriction as set(); safe to ignore when delete is attempted from a Server Component.
        }
      },
    },
    headers: {
      get(name) {
        return headerList.get(name) ?? undefined;
      },
    },
  });
};

