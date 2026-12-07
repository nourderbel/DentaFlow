import { NextRequest, NextResponse } from "next/server";
import { matchesPlatformLoginPath } from "@/server/platform/login-path";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/platform/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (matchesPlatformLoginPath(pathname)) {
    return NextResponse.rewrite(new URL("/platform/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)"],
};
