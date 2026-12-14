import { NextResponse, type NextRequest } from 'next/server';
import { GATE_COOKIE, LOGIN_PATH, gateToken, needsPassword, safeEqual, gateIsOff } from '@/lib/siteGate';

/**
 * The password gate (see lib/siteGate.ts). Runs before routes are rendered and before cached pages are served, so a
 * visitor without the cookie gets a redirect to the login page and nothing else. It applies only to the addresses
 * listed as `passwordPaths` in the projects' `project.ts` and to the login page; everything else passes through
 * untouched. The gated responses also say "do not index".
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isLogin = pathname === LOGIN_PATH;
  if (!isLogin && (gateIsOff() || !needsPassword(pathname))) return NextResponse.next();

  let response: NextResponse;

  if (isLogin) {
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
      login.searchParams.set('dalsi', pathname + search);
      response = NextResponse.redirect(login);
    }
  }

  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  // A redirect to the login page, or the login page itself, must never be reused for anyone else. Allowed pages keep
  // the cache headers that Next gives them (the ISR copy sits behind this proxy, which runs first).
  if (response.headers.has('location') || isLogin) response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  // Every address except the build's static files and robots.txt: which of them need the password is decided in the function
  // above (a matcher has to be a literal, and narrowing it would mean proving that every RSC and prefetch form of the page is still covered).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
