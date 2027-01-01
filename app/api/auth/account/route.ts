import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  AUTH_COOKIE_NAME,
  comparePassword,
  hashPassword,
  signToken,
  verifyToken,
} from '@/lib/auth';

export async function PATCH(req: NextRequest) {
  try {
    const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
    const session = token ? verifyToken(token) : null;
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const currentPassword = String(body.currentPassword || '');
    const nextUsernameRaw = body.username !== undefined ? String(body.username).trim().toLowerCase() : undefined;
    const nextPassword = body.newPassword !== undefined ? String(body.newPassword) : undefined;

    if (!currentPassword) {
      return NextResponse.json(
        { error: 'Current password is required to update login credentials' },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { id: session.userId },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: 'User account not found' }, { status: 404 });
    }

    const valid = await comparePassword(currentPassword, user.passwordHash);
    if (!valid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
    }

    const updateData: { username?: string; passwordHash?: string } = {};

    if (nextUsernameRaw !== undefined) {
      if (nextUsernameRaw.length < 3 || !/^[a-z0-9._@-]+$/.test(nextUsernameRaw)) {
        return NextResponse.json(
          { error: 'User ID must be at least 3 characters (letters, numbers, ., _, @, -)' },
          { status: 400 }
        );
      }
      if (nextUsernameRaw !== (user.username || '').toLowerCase()) {
        const conflict = await db.user.findFirst({
          where: { username: nextUsernameRaw, NOT: { id: user.id } },
        });
        if (conflict) {
          return NextResponse.json({ error: 'That User ID is already in use' }, { status: 409 });
        }
        updateData.username = nextUsernameRaw;
      }
    }

    if (nextPassword !== undefined && nextPassword.length > 0) {
      if (nextPassword.length < 4) {
        return NextResponse.json(
          { error: 'New password must be at least 4 characters long' },
          { status: 400 }
        );
      }
      updateData.passwordHash = await hashPassword(nextPassword);
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: 'Provide a new User ID or a new password to update' },
        { status: 400 }
      );
    }

    const updated = await db.user.update({
      where: { id: user.id },
      data: updateData,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        companyId: true,
      },
    });

    const newToken = signToken({
      userId: updated.id,
      username: updated.username || undefined,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      companyId: updated.companyId,
    });

    const response = NextResponse.json({
      success: true,
      user: {
        ...updated,
        username: updated.username || updated.email,
      },
    });

    response.cookies.set(AUTH_COOKIE_NAME, newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error: any) {
    console.error('Update account error:', error);
    return NextResponse.json({ error: error.message || 'Failed to update credentials' }, { status: 500 });
  }
}
