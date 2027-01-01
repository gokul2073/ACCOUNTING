import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { ALLOWED_USER_ROLES, requireAdminSession } from '@/lib/adminAuth';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdminSession(req);
    if ('errorResponse' in auth) return auth.errorResponse;

    const users = await db.user.findMany({
      where: { companyId: auth.session.companyId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ success: true, users });
  } catch (error: any) {
    console.error('List users error:', error);
    return NextResponse.json({ error: error.message || 'Failed to list users' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdminSession(req);
    if ('errorResponse' in auth) return auth.errorResponse;

    const body = await req.json();
    const name = String(body.name || '').trim();
    const username = String(body.username || body.userId || '').trim().toLowerCase();
    const rawEmail = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const requestedRole = String(body.role || 'SALES').trim().toUpperCase();

    if (!name) {
      return NextResponse.json({ error: 'Full Name is required' }, { status: 400 });
    }
    if (username.length < 3 || !/^[a-z0-9._@-]+$/.test(username)) {
      return NextResponse.json(
        { error: 'User ID must be at least 3 characters (letters, numbers, ., _, @, -)' },
        { status: 400 }
      );
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: 'Password must be at least 4 characters long' },
        { status: 400 }
      );
    }

    const role = (ALLOWED_USER_ROLES as readonly string[]).includes(requestedRole)
      ? requestedRole
      : 'SALES';

    const email = rawEmail || `${username.replace(/[^a-z0-9._-]/g, '_')}@balajiconveyors.local`;

    const existing = await db.user.findFirst({
      where: {
        OR: [{ username }, { email }],
      },
      select: { id: true, username: true, email: true },
    });

    if (existing) {
      if (existing.username === username) {
        return NextResponse.json({ error: `User ID "${username}" already exists` }, { status: 409 });
      }
      return NextResponse.json({ error: `Email "${email}" is already registered` }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);

    const created = await db.user.create({
      data: {
        companyId: auth.session.companyId,
        name,
        username,
        email,
        passwordHash,
        role,
        isActive: body.isActive !== false,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ success: true, user: created }, { status: 201 });
  } catch (error: any) {
    console.error('Create user error:', error);
    return NextResponse.json({ error: error.message || 'Failed to create user profile' }, { status: 500 });
  }
}
