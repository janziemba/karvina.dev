import { NextResponse, type NextRequest } from 'next/server';
import { GATE_COOKIE, LOGIN_PATH, gateToken, safeEqual, siteIsPublic } from '@/lib/siteGate';

/**
 * The password gate (see lib/siteGate.ts). Runs before routes are rendered and before cached pages are served, so a
 * visitor without the cookie gets a redirect to the login page and nothing else. While the site is private every
 * response also says "do not index".
 */
export async function proxy(request: NextRequest) {
  if (siteIsPublic()) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  let response: NextResponse;

  if (pathname === LOGIN_PATH) {
    response = NextResponse.next();
  } else {
    const password = process.env.WEBSITE_PASSWORD;
    const token = request.cookies.get(GATE_COOKIE)?.value;
    const allowed = Boolean(password && token) && safeEqual(token as string, await gateToken(password as string));
    if (allowed) {
      response = NextResponse.next();
    } else {
      const login = request.nextUrl.clone();
      login.pathname = LOGIN_PATH;
      login.search = '';
      if (pathname !== '/') login.searchParams.set('dalsi', pathname + search);
      response = NextResponse.redirect(login);
    }
  }

  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  // A redirect to the login page, or the login page itself, must never be reused for anyone else. Allowed pages keep
  // the cache headers that Next gives them (the ISR copy sits behind this proxy, which runs first).
  if (response.headers.has('location') || pathname === LOGIN_PATH) response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  // Everything except the build's static files and robots.txt (which has to stay readable, to say "do not crawl").
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
