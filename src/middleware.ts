import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { jwtVerify } from 'jose';

async function isValidAdminJwt(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) return false;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      audience: 'authenticated',
      issuer: 'growpesa',
    });
    return payload.app_role === 'admin';
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  // ADMIN ROUTE SECURITY CHECK
  if (request.nextUrl.pathname.startsWith('/admin')) {
    const adminJwt = request.cookies.get('growpesa_admin_jwt')?.value;
    const legacyToken = request.cookies.get('growpesa_admin_token')?.value;

    const jwtOk = await isValidAdminJwt(adminJwt);
    const legacyOk = legacyToken === 'secure_admin_6200';

    if (!jwtOk && !legacyOk) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  try {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });

    await supabase.auth.getUser();
  } catch (error) {
    console.error('Middleware Supabase Error:', error);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};