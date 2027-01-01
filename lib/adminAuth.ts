import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { AUTH_COOKIE_NAME, verifyToken, type UserSession } from '@/lib/auth';

export const ALLOWED_USER_ROLES = [
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
  'SALES',
  'PURCHASE',
  'INVENTORY',
  'VIEWER',
] as const;

export async function requireAdminSession(
  req: NextRequest
): Promise<{ session: UserSession } | { errorResponse: NextResponse }> {
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? verifyToken(token) : null;

  if (!session) {
    return {
      errorResponse: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  const actingUser = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, isActive: true, companyId: true },
  });

  if (!actingUser || !actingUser.isActive) {
    return {
      errorResponse: NextResponse.json({ error: 'Inactive or invalid user session' }, { status: 401 }),
    };
  }

  if (actingUser.role !== 'ADMIN') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Admin role is required to manage user profiles' },
        { status: 403 }
      ),
    };
  }

  return {
    session: {
      ...session,
      companyId: actingUser.companyId,
    },
  };
}
