import createMiddleware from 'next-intl/middleware';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

// Pages anyone can open without logging in (path after the locale)
const PUBLIC_PATHS = ['', '/login', '/signup', '/privacy', '/terms'];
export default async function proxy(request: NextRequest) {
  // 1. Let next-intl handle locale detection and redirects
  const response = intlMiddleware(request);

  // 2. Refresh the Supabase session and write updated cookies to the response
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 3. Work out the locale and the path without it
  const match = request.nextUrl.pathname.match(/^\/(en|hi|te)(\/.*)?$/);
  const locale = match?.[1] ?? routing.defaultLocale;
  const rest = (match?.[2] ?? '').replace(/\/$/, '');
  const isPublic = PUBLIC_PATHS.includes(rest);

  // 4. Not logged in and the page is private → go to login
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/login`;
    return NextResponse.redirect(url);
  }

  // 5. Logged in and visiting login/signup → go to contacts
  if (user && (rest === '/login' || rest === '/signup')) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/contacts`;
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)',
};