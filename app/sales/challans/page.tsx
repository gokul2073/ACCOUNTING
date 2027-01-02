'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Plus, Search, Truck, Printer, Pencil, Trash2 } from 'lucide-react';
import DocumentTrail from '@/components/ui/DocumentTrail';
import { notifyDataChanged, useLiveSync } from '@/lib/useLiveSync';

const DeliveryChallanPdfModal = dynamic(() => import('@/components/ui/DeliveryChallanPdfModal'), {
  ssr: false,
});

async function safeJsonParse(res: Response) {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return await res.json();
  }
  const text = await res.text();
  const titleMatch = text.match(/<title>(.*?)<\/title>/i);
  const errorMessage = titleMatch ? titleMatch[1] : text.slice(0, 150);
  throw new Error(`Server Error (${res.status}): ${errorMessage}`);
}

export default function DeliveryChallansPage() {
  const [challans, setChallans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedChallan, setSelectedChallan] = useState<any>(null);
  const [search, setSearch] = useState('');

  const fetchChallans = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    fetch('/api/sales/challans', { cache: 'no-store' })
      .then(safeJsonParse)
      .then((data) => {
        if (data.success) {
          setChallans(data.challans);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchChallans();
  }, [fetchChallans]);

  useLiveSync(fetchChallans);

  const handleDeleteChallan = async (id: string, challanNumber: string) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete Delivery Challan ${challanNumber}? This action cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      const res = await fetch(`/api/sales/challans/${id}`, { method: 'DELETE' });
      const data = await safeJsonParse(res);
      if (data.success) {
        notifyDataChanged('challans');
        fetchChallans();
      } else {
        alert(`Failed to delete delivery challan: ${data.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      alert(`Delete failed: ${err.message || 'Network error'}`);
    }
  };

  const filteredChallans = challans.filter(
    (dc) =>
      dc.challanNumber.toLowerCase().includes(search.toLowerCase()) ||
      dc.customer?.name?.toLowerCase().includes(search.toLowerCase()) ||
      (dc.vehicleNumber || '').toLowerCase().includes(search.toLowerCase())
  );

  const totalValue = challans.reduce((sum, dc) => sum + (Number(dc.totalAmount) || 0), 0);

  return (
    <div className="space-y-6 pb-12">
      <DocumentTrail
        steps={[
          { label: '1. Quotation', docNumber: 'QT-26-27/00001', status: 'COMPLETED' },
          { label: '2. Sales Order', docNumber: 'SO-26-27/00001', status: 'COMPLETED' },
          { label: '3. Delivery Challan', docNumber: 'DC-26-27/00001', status: 'ACTIVE' },
          { label: '4. GST Tax Invoice', docNumber: 'INV-26-27/00001', status: 'PENDING' },
        ]}
      />

      {/* Page Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-amber-600" />
            Delivery Challans (Non-GST Bill)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Create, print, and manage formal Non-GST Delivery Challans for material dispatch without tax.
          </p>
        </div>
        <Link
          href="/sales/challans/new"
          className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-md transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>New Delivery Challan</span>
        </Link>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Challans</p>
          <h3 className="text-xl font-extrabold text-slate-900 mt-1 font-mono">{challans.length}</h3>
          <p className="text-[11px] text-amber-600 font-semibold mt-0.5">Non-GST material dispatch notes</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Challan Value</p>
          <h3 className="text-xl font-extrabold text-slate-900 mt-1 font-mono">
            ₹{totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </h3>
          <p className="text-[11px] text-slate-500 font-semibold mt-0.5">Without GST / Tax</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Tax Regime</p>
          <h3 className="text-xl font-extrabold text-emerald-700 mt-1 font-mono">0% (Non-GST)</h3>
          <p className="text-[11px] text-slate-500 font-semibold mt-0.5">No CGST / SGST / IGST applied</p>
        </div>
      </div>

      {/* Table Container */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Challan No, Customer, or Vehicle No..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Showing {filteredChallans.length} challans
          </span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs font-medium">Loading delivery challans...</div>
        ) : filteredChallans.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs font-medium space-y-3">
            <Truck className="w-10 h-10 mx-auto text-slate-300" />
            <p>No delivery challans found.</p>
            <Link
              href="/sales/challans/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Create First Delivery Challan
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[780px]">
            <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px] border-b border-slate-200">
              <tr>
                <th className="p-3">Challan No</th>
                <th className="p-3">Date</th>
                <th className="p-3">Consignee / Customer</th>
                <th className="p-3">Vehicle / Transporter</th>
                <th className="p-3 text-center">Items</th>
                <th className="p-3 text-right">Amount (No GST)</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredChallans.map((dc) => (
                <tr key={dc.id} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3 font-mono font-bold text-blue-600">{dc.challanNumber}</td>
                  <td className="p-3">{new Date(dc.challanDate).toLocaleDateString('en-IN')}</td>
                  <td className="p-3 font-semibold text-slate-900">{dc.customer?.name}</td>
                  <td className="p-3 text-slate-600 font-mono text-[11px]">
                    {[dc.vehicleNumber, dc.transporter].filter(Boolean).join(' • ') || '—'}
                  </td>
                  <td className="p-3 text-center font-bold">{dc.items?.length || 0}</td>
                  <td className="p-3 text-right font-mono font-bold text-slate-900">
                    ₹{(Number(dc.totalAmount) || 0).toFixed(2)}
                  </td>
                  <td className="p-3 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                      {dc.status || 'DELIVERED'}
                    </span>
                  </td>
                  <td className="p-3 text-center flex items-center justify-center gap-2">
                    <button
                      onClick={() => setSelectedChallan(dc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded text-[11px] font-semibold shadow-sm transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / View</span>
                    </button>
                    <Link
                      href={`/sales/challans/new?edit=${dc.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-semibold transition-all"
                      title="Edit Delivery Challan"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </Link>
                    <button
                      onClick={() => handleDeleteChallan(dc.id, dc.challanNumber)}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold transition-all cursor-pointer"
                      title="Delete Delivery Challan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Delivery Challan PDF Modal */}
      <DeliveryChallanPdfModal
        isOpen={!!selectedChallan}
        onClose={() => setSelectedChallan(null)}
        challan={selectedChallan}
        onDeleteSuccess={fetchChallans}
      />
    </div>
  );
}
