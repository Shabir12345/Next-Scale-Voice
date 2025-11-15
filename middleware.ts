import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { env } from "@/lib/env";

const PUBLIC_ROUTES = new Set(["/login", "/signup", "/"]);

export async function middleware(request: NextRequest) {
  const response = NextResponse.next();
  const { pathname } = request.nextUrl;
  const usingDemoAuth = !env.SUPABASE_CONFIGURED;
  if (process.env.NODE_ENV !== "production") {
    console.info("[middleware] demo auth enabled:", usingDemoAuth);
  }

  const shouldProtect =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/voice");

  if (usingDemoAuth) {
    if (pathname === "/" || pathname === "/login" || pathname === "/signup") {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/dashboard";
      return NextResponse.redirect(redirectUrl);
    }

    return response;
  }

  if (!shouldProtect) {
    if (PUBLIC_ROUTES.has(pathname)) {
      return response;
    }
  }

  let hasSession = false;
  try {
    const supabase = createSupabaseRouteHandlerClient(request, response);
    const {
      data: { session },
    } = await supabase.auth.getSession();
    hasSession = Boolean(session);
  } catch (error) {
    console.warn(
      "[middleware] Supabase session lookup failed, allowing request through",
      error instanceof Error ? error.message : error,
    );
    hasSession = true;
  }

  if (!hasSession && pathname.startsWith("/dashboard")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("redirectedFrom", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (
    hasSession &&
    (pathname === "/login" || pathname === "/signup" || pathname === "/")
  ) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

