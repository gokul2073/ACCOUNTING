'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, Save, ArrowLeft, ShoppingCart } from 'lucide-react';
import { computeGstDocument, resolveStateInfo } from '@/modules/gst/engine';
import { notifyDataChanged } from '@/lib/useLiveSync';

export default function NewPurchaseInvoicePage() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [itemsMaster, setItemsMaster] = useState<any[]>([]);
  const [companyState, setCompanyState] = useState<{ state: string; stateCode: string }>({ state: '', stateCode: '' });

  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<any>(null);
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState(`BILL-${Math.floor(1000 + Math.random() * 9000)}`);
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]);
  const [notes, setNotes] = useState('Purchase bill received and verified with GRN.');

  const [lineItems, setLineItems] = useState<any[]>([
    { itemId: '', itemCode: '', description: '', hsnCode: '7208', quantity: 50, unit: 'pcs', rate: 400, discount: 0, gstRate: 18 },
  ]);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/company')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.company) {
          const resolved = resolveStateInfo(d.company.state, d.company.stateCode);
          setCompanyState({ state: resolved.state || d.company.state || '', stateCode: resolved.stateCode || d.company.stateCode || '' });
        }
      });

    fetch('/api/suppliers')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setSuppliers(d.suppliers);
      });

    fetch('/api/items')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setItemsMaster(d.items);
      });
  }, []);

  const handleSupplierChange = (id: string) => {
    setSelectedSupplierId(id);
    const found = suppliers.find((s) => s.id === id);
    setSelectedSupplier(found || null);
  };

  const handleItemSelect = (index: number, itemId: string) => {
    const masterItem = itemsMaster.find((i) => i.id === itemId);
    if (!masterItem) return;

    const updated = [...lineItems];
    updated[index] = {
      ...updated[index],
      itemId: masterItem.id,
      itemCode: masterItem.itemCode,
      description: masterItem.name,
      hsnCode: masterItem.hsnCode?.code || '7208',
      unit: masterItem.unit?.symbol || updated[index].unit || 'pcs',
      rate: masterItem.purchasePrice || 0,
      gstRate: masterItem.gstRate?.rate || 18,
    };
    setLineItems(updated);
  };

  const handleLineChange = (index: number, field: string, value: any) => {
    const updated = [...lineItems];
    updated[index][field] = value;
    setLineItems(updated);
  };

  const addLine = () => {
    setLineItems([
      ...lineItems,
      { itemId: '', itemCode: '', description: '', hsnCode: '7208', quantity: 1, unit: 'pcs', rate: 0, discount: 0, gstRate: 18 },
    ]);
  };

  const removeLine = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const effectiveCompanyState = companyState.stateCode || companyState.state;
  const effectiveSupplierState = selectedSupplier?.stateCode || selectedSupplier?.state || effectiveCompanyState;

  const gstSummary = computeGstDocument({
    companyStateOrCode: effectiveCompanyState,
    partyStateOrCode: effectiveSupplierState,
    items: lineItems,
    discountMode: 'TOTAL',
  });

  const isInterState = gstSummary.isInterState;
  const subtotal = gstSummary.subtotal;
  const taxableAmount = gstSummary.taxableAmount;
  const cgstTotal = gstSummary.cgstTotal;
  const sgstTotal = gstSummary.sgstTotal;
  const igstTotal = gstSummary.igstTotal;
  const grandTotal = gstSummary.grandTotal;

  const calculatedItems = gstSummary.lines.map((line) => ({
    ...line.raw,
    taxableValue: line.taxableValue,
    cgstAmount: line.cgstAmount,
    sgstAmount: line.sgstAmount,
    igstAmount: line.igstAmount,
    totalAmount: line.totalAmount,
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplierId) {
      alert('Please select a supplier.');
      return;
    }
    if (lineItems.some((i) => !i.itemId)) {
      alert('Please select valid products for all line items.');
      return;
    }

    setSaving(true);

    try {
      const res = await fetch('/api/purchases/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId: selectedSupplierId,
          supplierInvoiceNo,
          invoiceDate,
          dueDate,
          notes,
          items: calculatedItems,
        }),
      });

      const data = await res.json();
      if (data.success) {
        notifyDataChanged('purchases');
        router.push('/purchase/invoices');
      } else {
        alert(data.error || 'Failed to record purchase bill');
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 transition-all"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Record Purchase Bill</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Increases stock in Main Godown & posts Accounting Purchase Journal + Input GST ITC.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-md transition-all active:scale-95 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Recording Bill...' : 'Post Purchase Bill'}</span>
        </button>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Select Supplier *</label>
          <select
            value={selectedSupplierId}
            onChange={(e) => handleSupplierChange(e.target.value)}
            required
            className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white font-semibold"
          >
            <option value="">-- Choose Supplier --</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.gstin || 'URP'})
              </option>
            ))}
          </select>
          {selectedSupplier && (
            <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <p className="font-bold text-slate-900">{selectedSupplier.name}</p>
              <p className="text-[11px] text-slate-600">GSTIN: {selectedSupplier.gstin || 'URP'}</p>
              <p className="text-[11px] text-slate-600">
                State: {selectedSupplier.state} ({selectedSupplier.stateCode})
              </p>
              <span
                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded mt-1 ${
                  isInterState ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                }`}
              >
                {isInterState ? 'Inter-State (Input IGST Claim)' : 'Intra-State (Input CGST + SGST Claim)'}
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Supplier Bill / Invoice No *</label>
          <input
            type="text"
            value={supplierInvoiceNo}
            onChange={(e) => setSupplierInvoiceNo(e.target.value)}
            required
            className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
          />

          <label className="block text-xs font-bold text-slate-700 mt-4 mb-1">Bill Date *</label>
          <input
            type="date"
            value={invoiceDate}
            onChange={(e) => setInvoiceDate(e.target.value)}
            required
            className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Notes / Verification</label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">Purchased Items & Input Tax</h3>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
            <tr>
              <th className="p-2 w-10">#</th>
              <th className="p-2 w-56">Item / Product</th>
              <th className="p-2 w-16">HSN</th>
              <th className="p-2 w-16">Qty</th>
              <th className="p-2 w-24">Unit</th>
              <th className="p-2 w-24">Cost (₹)</th>
              <th className="p-2 w-24">GST %</th>
              <th className="p-2 w-24 text-right">Taxable (₹)</th>
              <th className="p-2 w-24 text-right">Total (₹)</th>
              <th className="p-2 w-10 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {lineItems.map((item, idx) => {
              const calc = calculatedItems[idx];
              return (
                <tr key={idx} className="hover:bg-slate-50/50">
                  <td className="p-2 font-bold text-slate-400">{idx + 1}</td>
                  <td className="p-2">
                    <select
                      value={item.itemId}
                      onChange={(e) => handleItemSelect(idx, e.target.value)}
                      required
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-semibold"
                    >
                      <option value="">-- Choose Item --</option>
                      {itemsMaster.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.itemCode})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={item.hsnCode}
                      onChange={(e) => handleLineChange(idx, 'hsnCode', e.target.value)}
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-mono text-center"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => handleLineChange(idx, 'quantity', parseFloat(e.target.value) || 0)}
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-semibold text-center"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={item.unit || 'pcs'}
                      onChange={(e) => handleLineChange(idx, 'unit', e.target.value)}
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-semibold text-center focus:bg-white"
                    >
                      <option value="pcs">pcs (Pieces)</option>
                      <option value="mtrs">mtrs (Meters)</option>
                      <option value="nos">nos (Numbers)</option>
                      <option value="kg">kg (Kilograms)</option>
                      <option value="set">set (Sets)</option>
                      <option value="box">box (Boxes)</option>
                      <option value="sq.ft">sq.ft (Sq. Ft)</option>
                      <option value="tonne">tonne (Tonnes)</option>
                      <option value="roll">roll (Rolls)</option>
                      <option value="ltr">ltr (Liters)</option>
                      {item.unit && !['pcs', 'mtrs', 'nos', 'kg', 'set', 'box', 'sq.ft', 'tonne', 'roll', 'ltr'].includes(item.unit) && (
                        <option value={item.unit}>{item.unit}</option>
                      )}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      step="0.01"
                      value={item.rate}
                      onChange={(e) => handleLineChange(idx, 'rate', parseFloat(e.target.value) || 0)}
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-mono text-right"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={item.gstRate}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        handleLineChange(idx, 'gstRate', isNaN(val) ? 0 : val);
                      }}
                      className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded text-center font-semibold"
                    >
                      <option value={28}>28%</option>
                      <option value={18}>18%</option>
                      <option value={12}>12%</option>
                      <option value={5}>5%</option>
                      <option value={0}>0%</option>
                    </select>
                  </td>
                  <td className="p-2 text-right font-mono font-semibold">₹{calc.taxableValue.toFixed(2)}</td>
                  <td className="p-2 text-right font-mono font-bold text-slate-900">₹{calc.totalAmount.toFixed(2)}</td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded transition-all"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <button
          type="button"
          onClick={addLine}
          className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-md transition-all"
        >
          <Plus className="w-4 h-4" /> Add Line Row
        </button>

        <div className="border-t border-slate-200 pt-4 flex justify-end">
          <div className="w-80 bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal:</span>
              <span className="font-mono font-semibold">₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-900 font-bold border-t border-b border-slate-200 py-1">
              <span>Taxable Amount:</span>
              <span className="font-mono font-semibold">₹{taxableAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Input CGST Claim:</span>
              <span className={`font-mono font-semibold ${isInterState ? 'text-slate-400' : 'text-blue-600'}`}>
                ₹{cgstTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Input SGST Claim:</span>
              <span className={`font-mono font-semibold ${isInterState ? 'text-slate-400' : 'text-blue-600'}`}>
                ₹{sgstTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Input IGST Claim:</span>
              <span className={`font-mono font-semibold ${!isInterState ? 'text-slate-400' : 'text-purple-600'}`}>
                ₹{igstTotal.toFixed(2)}
              </span>
            </div>
            <div className="border-t border-slate-300 pt-2 flex justify-between text-sm font-extrabold text-slate-900">
              <span>Bill Payable Total:</span>
              <span className="font-mono">₹{grandTotal.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
