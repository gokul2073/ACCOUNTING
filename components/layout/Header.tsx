'use client';

import React from 'react';
import Link from 'next/link';
import { Search, Plus, Building, CheckCircle2, Menu, LogOut, User } from 'lucide-react';
import type { ActiveUserInfo } from '@/components/layout/AppShell';

interface HeaderProps {
  onMenuClick?: () => void;
  currentUser?: ActiveUserInfo | null;
  onLogout?: () => void;
}

export default function Header({ onMenuClick, currentUser, onLogout }: HeaderProps) {
  return (
    <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20 shadow-sm no-print">
      {/* Left: Mobile Menu + Search & Company Context */}
      <div className="flex items-center gap-2 sm:gap-4 lg:gap-6 min-w-0">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            className="lg:hidden p-2 -ml-1 text-slate-700 hover:bg-slate-100 rounded-md transition-colors flex-shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="flex sm:hidden items-center gap-1.5 min-w-0">
          <span className="font-bold text-xs text-slate-900 truncate">BALAJI CONVEYORS</span>
        </div>

        <div className="relative hidden sm:block w-52 md:w-64 lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search Invoices, Customers, Items..."
            className="w-full pl-9 pr-4 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-800 placeholder:text-slate-400"
          />
        </div>

        <div className="hidden xl:flex items-center gap-2 px-3 py-1 bg-blue-50/80 border border-blue-100 rounded-md">
          <Building className="w-3.5 h-3.5 text-blue-600" />
          <span className="text-xs font-semibold text-blue-950">BALAJI CONVEYORS</span>
          <span className="text-[10px] text-blue-600 bg-blue-100 px-1.5 py-0.2 rounded font-bold">
            GSTIN: 33AANFB9381J1Z0
          </span>
        </div>
      </div>

      {/* Right: Quick Actions & User Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
        <Link
          href="/sales/invoices/new"
          className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] sm:text-xs font-medium rounded-md shadow-sm shadow-blue-500/20 transition-all active:scale-95 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="sm:hidden">Invoice</span>
          <span className="hidden sm:inline">New Sales Invoice</span>
        </Link>

        <Link
          href="/sales/challans/new"
          className="flex sm:hidden items-center gap-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium rounded-md shadow-sm transition-all active:scale-95 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Challan</span>
        </Link>

        <Link
          href="/purchase/invoices/new"
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded-md shadow-sm transition-all active:scale-95 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Purchase Bill</span>
        </Link>

        <div className="hidden md:block h-6 w-px bg-slate-200 mx-1" />

        {currentUser && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-md border border-slate-200 text-xs text-slate-700">
            <User className="w-3.5 h-3.5 text-slate-500" />
            <span className="font-mono font-semibold">{currentUser.username}</span>
          </div>
        )}

        <div className="hidden xl:flex items-center gap-2">
          <p className="text-[10px] text-emerald-600 font-medium flex items-center justify-end gap-1">
            <CheckCircle2 className="w-3 h-3" /> Balanced
          </p>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        )}
      </div>
    </header>
  );
}
