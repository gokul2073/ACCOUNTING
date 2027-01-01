import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { ALLOWED_USER_ROLES, requireAdminSession } from '@/lib/adminAuth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminSession(req);
    if ('errorResponse' in auth) return auth.errorResponse;

    const { id } = await context.params;
    const body = await req.json();

    const target = await db.user.findFirst({
      where: { id, companyId: auth.session.companyId },
    });
    if (!target) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 404 });
    }

    if (target.id === auth.session.userId && body.isActive === false) {
      return NextResponse.json(
        { error: 'You cannot disable your own currently active Admin account' },
        { status: 400 }
      );
    }
    if (target.id === auth.session.userId && body.role && body.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'You cannot remove Admin role from your own active account' },
        { status: 400 }
      );
    }

    const updateData: {
      name?: string;
      username?: string;
      email?: string;
      role?: string;
      isActive?: boolean;
      passwordHash?: string;
    } = {};

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
      updateData.name = name;
    }

    if (body.username !== undefined) {
      const username = String(body.username).trim().toLowerCase();
      if (username.length < 3 || !/^[a-z0-9._@-]+$/.test(username)) {
        return NextResponse.json(
          { error: 'User ID must be at least 3 characters (letters, numbers, ., _, @, -)' },
          { status: 400 }
        );
      }
      const conflict = await db.user.findFirst({
        where: { username, NOT: { id } },
      });
      if (conflict) {
        return NextResponse.json({ error: `User ID "${username}" is already in use` }, { status: 409 });
      }
      updateData.username = username;
    }

    if (body.role !== undefined) {
      const role = String(body.role).trim().toUpperCase();
      if (!(ALLOWED_USER_ROLES as readonly string[]).includes(role)) {
        return NextResponse.json({ error: `Invalid role: ${role}` }, { status: 400 });
      }
      updateData.role = role;
    }

    if (body.isActive !== undefined) {
      updateData.isActive = Boolean(body.isActive);
    }

    if (body.password !== undefined && String(body.password).length > 0) {
      const pwd = String(body.password);
      if (pwd.length < 4) {
        return NextResponse.json(
          { error: 'Password must be at least 4 characters long' },
          { status: 400 }
        );
      }
      updateData.passwordHash = await hashPassword(pwd);
    }

    const updated = await db.user.update({
      where: { id },
      data: updateData,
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

    return NextResponse.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Update user error:', error);
    return NextResponse.json({ error: error.message || 'Failed to update user profile' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminSession(req);
    if ('errorResponse' in auth) return auth.errorResponse;

    const { id } = await context.params;
    if (id === auth.session.userId) {
      return NextResponse.json(
        { error: 'You cannot delete your own currently signed-in account' },
        { status: 400 }
      );
    }

    const target = await db.user.findFirst({
      where: { id, companyId: auth.session.companyId },
    });
    if (!target) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 404 });
    }

    await db.user.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Delete user error:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete user profile' }, { status: 500 });
  }
}
