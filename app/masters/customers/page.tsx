'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Users, Phone, Mail, MapPin, Pencil, Trash2 } from 'lucide-react';
import { INDIAN_STATES, resolveStateInfo } from '@/modules/gst/engine';
import { notifyDataChanged, useLiveSync } from '@/lib/useLiveSync';

let cachedCustomers: any[] | null = null;

export default function CustomersPage() {
  const [customers, setCustomers] = useState<any[]>(cachedCustomers || []);
  const [loading, setLoading] = useState(!cachedCustomers);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    legalName: '',
    customerCode: '',
    gstin: '',
    pan: '',
    phone: '',
    email: '',
    billingAddress: '',
    shippingAddress: '',
    state: 'Tamil Nadu',
    stateCode: '33',
    pinCode: '635126',
    creditLimit: '500000',
    contactPerson: '',
  });

  const loadCustomers = useCallback((silent = false) => {
    if (!silent && !cachedCustomers) setLoading(true);
    fetch('/api/customers', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          cachedCustomers = data.customers;
          setCustomers(data.customers);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  useLiveSync(loadCustomers);

  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormData({
      name: '',
      legalName: '',
      customerCode: '',
      gstin: '',
      pan: '',
      phone: '',
      email: '',
      billingAddress: '',
      shippingAddress: '',
      state: 'Tamil Nadu',
      stateCode: '33',
      pinCode: '635126',
      creditLimit: '500000',
      contactPerson: '',
    });
    setShowModal(true);
  };

  const handleOpenEditModal = (cust: any) => {
    setEditingId(cust.id);
    setFormData({
      name: cust.name || '',
      legalName: cust.legalName || '',
      customerCode: cust.customerCode || '',
      gstin: cust.gstin || '',
      pan: cust.pan || '',
      phone: cust.phone || '',
      email: cust.email || '',
      billingAddress: cust.billingAddress || '',
      shippingAddress: cust.shippingAddress || '',
      state: cust.state || 'Tamil Nadu',
      stateCode: cust.stateCode || '33',
      pinCode: cust.pinCode || '635126',
      creditLimit: (cust.creditLimit || 0).toString(),
      contactPerson: cust.contactPerson || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingId ? `/api/customers/${editingId}` : '/api/customers';
    const method = editingId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    const data = await res.json();
    if (data.success) {
      notifyDataChanged('customers');
      setShowModal(false);
      loadCustomers();
    } else {
      alert(data.error || 'Failed to save customer');
    }
  };

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.gstin && c.gstin.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Customer Master</h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage customer contacts, GSTIN tax identifiers, addresses, and credit limits.
          </p>
        </div>
        <button
          onClick={handleOpenAddModal}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-md shadow-blue-600/30 transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Customer</span>
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Customer Name or GSTIN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Total Customers: {filtered.length}
          </span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs font-medium">Loading customers...</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px] border-b border-slate-200">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Customer Name</th>
                <th className="p-3">GSTIN</th>
                <th className="p-3">State & Code</th>
                <th className="p-3">Phone & Email</th>
                <th className="p-3 text-right">Credit Limit (₹)</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((cust) => (
                <tr key={cust.id} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3 font-mono font-bold text-blue-600">{cust.customerCode}</td>
                  <td className="p-3 font-bold text-slate-900">{cust.name}</td>
                  <td className="p-3 font-mono text-slate-600">{cust.gstin || 'URP'}</td>
                  <td className="p-3">{cust.state} ({cust.stateCode})</td>
                  <td className="p-3 text-slate-600">{cust.phone}</td>
                  <td className="p-3 text-right font-mono font-semibold">₹{cust.creditLimit.toLocaleString('en-IN')}</td>
                  <td className="p-3 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      ACTIVE
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    <button
                      onClick={() => handleOpenEditModal(cust)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold rounded shadow-sm transition-all"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              {editingId ? 'Edit Customer' : 'Add New Customer'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">GSTIN</label>
                <input
                  type="text"
                  value={formData.gstin}
                  onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded font-mono uppercase"
                  placeholder="33AANFB9381J1Z0"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">State Name</label>
                <select
                  value={resolveStateInfo(formData.state, formData.stateCode).stateCode || formData.stateCode}
                  onChange={(e) => {
                    const matched = INDIAN_STATES.find((s) => s.code === e.target.value);
                    if (matched) {
                      setFormData({ ...formData, state: matched.name, stateCode: matched.code });
                    }
                  }}
                  className="w-full p-2 border border-slate-200 rounded bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">State Code</label>
                <input
                  type="text"
                  value={formData.stateCode}
                  onChange={(e) => setFormData({ ...formData, stateCode: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phone *</label>
                <input
                  type="text"
                  required
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Credit Limit (₹)</label>
                <input
                  type="number"
                  value={formData.creditLimit}
                  onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Billing Address *</label>
                <textarea
                  required
                  value={formData.billingAddress}
                  onChange={(e) => setFormData({ ...formData, billingAddress: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded"
                  rows={2}
                />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Shipping Address <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  value={formData.shippingAddress}
                  onChange={(e) => setFormData({ ...formData, shippingAddress: e.target.value })}
                  placeholder="Optional shipping / delivery address..."
                  className="w-full p-2 border border-slate-200 rounded"
                  rows={2}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded shadow"
              >
                {editingId ? 'Update Customer' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
