'use client';

import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  Shield,
  CheckCircle2,
  Ban,
} from 'lucide-react';

interface ManagedUser {
  id: string;
  name: string;
  username: string | null;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

const ROLE_OPTIONS = [
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
  'SALES',
  'PURCHASE',
  'INVENTORY',
  'VIEWER',
];

interface UserManagementSectionProps {
  currentUserId: string;
  currentUserRole: string;
}

export default function UserManagementSection({
  currentUserId,
  currentUserRole,
}: UserManagementSectionProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    role: 'SALES',
  });

  const isAdmin = currentUserRole === 'ADMIN';

  const loadUsers = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await fetch('/api/auth/users');
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers(data.users);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
    }
  }, [isAdmin]);

  if (!isAdmin) return null;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreating(true);
    try {
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: `User profile "${data.user.username}" (${data.user.role}) created! They can now log in with their User ID and password.`,
        });
        setNewUser({ name: '', username: '', email: '', password: '', role: 'SALES' });
        await loadUsers();
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to create user profile.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while creating user profile.' });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (u: ManagedUser) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: `${u.username || u.email} is now ${data.user.isActive ? 'Active' : 'Disabled'}.`,
        });
        await loadUsers();
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to update status.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error updating user status.' });
    }
  };

  const handleRoleChange = async (u: ManagedUser, nextRole: string) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: `Updated role for "${u.username || u.email}" to ${nextRole}.`,
        });
        await loadUsers();
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to update role.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error updating role.' });
    }
  };

  const handleResetPassword = async (u: ManagedUser) => {
    const newPassword = window.prompt(
      `Enter new password for "${u.username || u.email}" (min 4 characters):`
    );
    if (!newPassword) return;
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: `Password updated for "${u.username || u.email}".`,
        });
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to reset password.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error resetting password.' });
    }
  };

  const handleDeleteUser = async (u: ManagedUser) => {
    if (!window.confirm(`Delete user profile "${u.username || u.email}"? This cannot be undone.`)) {
      return;
    }
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/users/${u.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: `Deleted user profile "${u.username || u.email}".`,
        });
        await loadUsers();
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to delete user profile.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error deleting user profile.' });
    }
  };

  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            <span>User Profiles &amp; Access Management</span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Create additional login profiles for staff with their own User ID, password, and role.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold self-start sm:self-auto">
          <Shield className="w-3 h-3" /> Admin Only
        </span>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create New User Form */}
      <form
        onSubmit={handleCreateUser}
        className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
      >
        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-blue-600" />
          <span>Create Another User Profile</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Full Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Rajesh Kumar"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="w-full p-2 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-slate-700 font-semibold mb-1">User ID *</label>
            <input
              type="text"
              required
              placeholder="e.g. rajesh"
              value={newUser.username}
              onChange={(e) => setNewUser({ ...newUser, username: e.target.value.toLowerCase() })}
              className="w-full p-2 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-slate-700 font-semibold mb-1">Role</label>
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="w-full p-2 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-700 font-semibold mb-1">
              Password *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="Min 4 characters"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="w-full p-2 pr-8 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="p-1 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-slate-700 font-semibold mb-1">
              Email <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="email"
              placeholder="Optional — auto-assigned if blank"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full p-2 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{creating ? 'Creating Profile...' : 'Create User Profile'}</span>
          </button>
        </div>
      </form>

      {/* Existing Users Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-400">Loading user profiles...</div>
        ) : (
          <table className="w-full text-xs text-left min-w-[680px]">
            <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px] border-b border-slate-200">
              <tr>
                <th className="p-3">Full Name</th>
                <th className="p-3">User ID</th>
                <th className="p-3">Email</th>
                <th className="p-3">Role</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="p-3 font-semibold text-slate-900">
                      {u.name}{' '}
                      {isSelf && (
                        <span className="ml-1 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[10px] font-bold">
                          You
                        </span>
                      )}
                    </td>
                    <td className="p-3 font-mono font-bold text-blue-700">
                      {u.username || '—'}
                    </td>
                    <td className="p-3 text-slate-500 font-mono text-[11px]">{u.email}</td>
                    <td className="p-3">
                      {isSelf ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {u.role}
                        </span>
                      ) : (
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value)}
                          className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded font-semibold"
                        >
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.isActive
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {u.isActive ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </>
                        ) : (
                          <>
                            <Ban className="w-3 h-3" /> Disabled
                          </>
                        )}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u)}
                          className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                          title="Reset Password"
                        >
                          <KeyRound className="w-3 h-3" /> Reset Pass
                        </button>
                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded text-[11px] font-semibold cursor-pointer"
                            >
                              {u.isActive ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded cursor-pointer"
                              title="Delete User Profile"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
