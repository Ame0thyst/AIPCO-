import { NextRequest, NextResponse } from 'next/server';

const TOKEN_SECRET = process.env.TOKEN_SECRET || '';

async function verifyToken(token: string): Promise<boolean> {
  if (!TOKEN_SECRET) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [timestamp, rand, hmac] = parts;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(TOKEN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${rand}`));
  const expected = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');

  if (hmac !== expected) return false;
  const age = Date.now() - parseInt(timestamp, 10);
  return age < 24 * 60 * 60 * 1000;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === '/login' || pathname === '/api/auth') {
    return NextResponse.next();
  }

  if (pathname.startsWith('/_next') || pathname.startsWith('/logo') || pathname.endsWith('.svg') || pathname.endsWith('.ico')) {
    return NextResponse.next();
  }

  const token = request.cookies.get('auth_token')?.value;
  const valid = token ? await verifyToken(token) : false;

  if (!valid) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
