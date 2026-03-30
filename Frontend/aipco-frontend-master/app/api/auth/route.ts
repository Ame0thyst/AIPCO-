import { NextRequest, NextResponse } from 'next/server';
import { generateToken } from '@/lib/auth';

const LOGIN_USERNAME = process.env.LOGIN_USERNAME || '';
const LOGIN_PASSWORD = process.env.LOGIN_PASSWORD || '';

export async function POST(request: NextRequest) {
  try {
    const { username, password } = await request.json();

    if (!LOGIN_USERNAME || !LOGIN_PASSWORD) {
      return NextResponse.json({ error: 'Login not configured' }, { status: 500 });
    }

    if (username !== LOGIN_USERNAME || password !== LOGIN_PASSWORD) {
      return NextResponse.json({ error: 'Username atau password salah' }, { status: 401 });
    }

    const token = generateToken();
    const isHttps = request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https');
    const res = NextResponse.json({ success: true });
    res.cookies.set('auth_token', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'strict' : 'lax',
      maxAge: 24 * 60 * 60,
      path: '/',
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
