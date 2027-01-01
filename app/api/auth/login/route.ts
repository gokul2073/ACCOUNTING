import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { AUTH_COOKIE_NAME, comparePassword, signToken } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body.userId || body.username || body.email || '').trim();
    const password = String(body.password || '');

    if (!rawIdentifier || !password) {
      return NextResponse.json(
        { error: 'User ID and password are required' },
        { status: 400 }
      );
    }

    const normalized = rawIdentifier.toLowerCase();

    const user = await db.user.findFirst({
      where: {
        OR: [
          { username: normalized },
          { email: normalized },
          { id: rawIdentifier },
        ],
      },
      include: { company: true },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: 'Invalid User ID or inactive account' },
        { status: 401 }
      );
    }

    const isValidPassword = await comparePassword(password, user.passwordHash);
    if (!isValidPassword) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
    }

    const token = signToken({
      userId: user.id,
      username: user.username || undefined,
      email: user.email,
      name: user.name,
      role: user.role,
      companyId: user.companyId,
    });

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        username: user.username || user.email,
        email: user.email,
        role: user.role,
        company: user.company,
      },
    });

    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
