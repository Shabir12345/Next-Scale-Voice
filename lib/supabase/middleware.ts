import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import type { Database } from "@/types/database";

export const createSupabaseRouteHandlerClient = (
  req: NextRequest,
  res: NextResponse,
): SupabaseClient<Database> =>
  createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      get(name) {
        return req.cookies.get(name)?.value;
      },
      set(name, value, options) {
        res.cookies.set({
          name,
          value,
          ...options,
        });
      },
      remove(name, options) {
        res.cookies.delete({
          name,
          ...options,
        });
      },
    },
  });

