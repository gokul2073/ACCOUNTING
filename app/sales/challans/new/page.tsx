'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Trash2, Save, ArrowLeft, UserPlus, PackagePlus, Truck } from 'lucide-react';
import QuickAddCustomerModal from '@/components/ui/QuickAddCustomerModal';
import QuickAddProductModal from '@/components/ui/QuickAddProductModal';
import { notifyDataChanged } from '@/lib/useLiveSync';

function DeliveryChallanFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');

  const [customers, setCustomers] = useState<any[]>([]);
  const [itemsMaster, setItemsMaster] = useState<any[]>([]);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [challanNumber, setChallanNumber] = useState('');
  const [challanDate, setChallanDate] = useState(new Date().toISOString().split('T')[0]);
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [transporter, setTransporter] = useState('');
  const [reason, setReason] = useState('SUPPLY');
  const [shippingAddress, setShippingAddress] = useState('');
  const [remarks, setRemarks] = useState('Materials dispatched in good condition as per customer order.');

  const [lineItems, setLineItems] = useState<any[]>([
    { itemId: '', itemCode: '', description: '', quantity: 1, unit: 'pcs', rate: 0 },
  ]);

  const [saving, setSaving] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(Boolean(editId));
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [activeProductRowIndex, setActiveProductRowIndex] = useState<number>(0);

  useEffect(() => {
    fetch('/api/customers')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCustomers(d.customers);
      });

    fetch('/api/items')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setItemsMaster(d.items);
      });
  }, []);

  useEffect(() => {
    if (!editId) return;
    setLoadingEdit(true);
    fetch(`/api/sales/challans/${editId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.challan) {
          const dc = d.challan;
          setSelectedCustomerId(dc.customerId || '');
          setSelectedCustomer(dc.customer || null);
          setChallanNumber(dc.challanNumber || '');
          if (dc.challanDate) setChallanDate(new Date(dc.challanDate).toISOString().split('T')[0]);
          setPoNumber(dc.poNumber || '');
          setPoDate(dc.poDate ? new Date(dc.poDate).toISOString().split('T')[0] : '');
          setVehicleNumber(dc.vehicleNumber || '');
          setTransporter(dc.transporter || '');
          setReason(dc.reason || 'SUPPLY');
          setShippingAddress(dc.shippingAddress || '');
          setRemarks(dc.remarks || '');
          if (dc.items?.length) {
            setLineItems(
              dc.items.map((it: any) => ({
                itemId: it.itemId,
                itemCode: it.itemCode,
                description: it.description,
                quantity: Number(it.quantity) || 1,
                unit: it.unit || 'pcs',
                rate: Number(it.rate) || 0,
              }))
            );
          }
        }
      })
      .finally(() => setLoadingEdit(false));
  }, [editId]);

  const handleCustomerCreated = (newCustomer: any) => {
    setCustomers((prev) => [...prev, newCustomer]);
    setSelectedCustomerId(newCustomer.id);
    setSelectedCustomer(newCustomer);
    setShippingAddress(newCustomer.shippingAddress || '');
  };

  const handleProductCreated = (newProduct: any) => {
    setItemsMaster((prev) => [...prev, newProduct]);
    const updated = [...lineItems];
    const targetIdx = activeProductRowIndex < updated.length ? activeProductRowIndex : updated.length - 1;
    if (targetIdx >= 0 && updated[targetIdx]) {
      updated[targetIdx] = {
        ...updated[targetIdx],
        itemId: newProduct.id,
        itemCode: newProduct.itemCode,
        description: newProduct.name,
        unit: newProduct.unit?.symbol || 'pcs',
        rate: newProduct.salesPrice || 0,
      };
      setLineItems(updated);
    }
  };

  const handleCustomerChange = (id: string) => {
    setSelectedCustomerId(id);
    const found = customers.find((c) => c.id === id);
    setSelectedCustomer(found || null);
    setShippingAddress(found?.shippingAddress || '');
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
      unit: masterItem.unit?.symbol || updated[index].unit || 'pcs',
      rate: masterItem.salesPrice || 0,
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
      { itemId: '', itemCode: '', description: '', quantity: 1, unit: 'pcs', rate: 0 },
    ]);
  };

  const removeLine = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const totalQty = lineItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const totalAmount = Number(
    lineItems
      .reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.rate) || 0), 0)
      .toFixed(2)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      alert('Please select a customer.');
      return;
    }
    if (lineItems.some((i) => !i.itemId)) {
      alert('Please select valid products for all line items.');
      return;
    }

    setSaving(true);
    try {
      const endpoint = editId ? `/api/sales/challans/${editId}` : '/api/sales/challans';
      const method = editId ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomerId,
          challanNumber: challanNumber.trim() || undefined,
          challanDate,
          poNumber,
          poDate: poDate || null,
          vehicleNumber,
          transporter,
          reason,
          shippingAddress: shippingAddress.trim(),
          remarks,
          items: lineItems.map((it) => ({
            itemId: it.itemId,
            itemCode: it.itemCode,
            description: it.description,
            quantity: Number(it.quantity) || 0,
            unit: it.unit || 'pcs',
            rate: Number(it.rate) || 0,
          })),
        }),
      });

      const data = await res.json();
      if (data.success) {
        notifyDataChanged('challans');
        router.push('/sales/challans');
      } else {
        alert(data.error || `Failed to ${editId ? 'update' : 'create'} delivery challan`);
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loadingEdit) {
    return (
      <div className="max-w-5xl mx-auto p-12 text-center text-xs text-slate-500 font-medium">
        Loading delivery challan details...
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="max-w-5xl mx-auto space-y-6 pb-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 transition-all cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <Truck className="w-5 h-5 text-amber-600" />
                <span>{editId ? 'Edit Delivery Challan (Non-GST)' : 'Create Delivery Challan (Non-GST)'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Formal Non-GST dispatch bill &amp; material challan (no CGST / SGST / IGST applied).
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? editId
                  ? 'Updating Challan...'
                  : 'Saving Challan...'
                : editId
                ? 'Update Delivery Challan'
                : 'Save Delivery Challan'}
            </span>
          </button>
        </div>

        {/* Consignee & Dispatch Details */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-xs font-bold text-slate-700">Select Consignee / Customer *</label>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(true)}
                className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" /> + Add Customer
              </button>
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                if (e.target.value === '__ADD_NEW_CUSTOMER__') {
                  setIsCustomerModalOpen(true);
                } else {
                  handleCustomerChange(e.target.value);
                }
              }}
              required
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500/20 font-semibold"
            >
              <option value="">-- Choose Customer --</option>
              <option value="__ADD_NEW_CUSTOMER__" className="font-bold text-blue-600 bg-blue-50">
                ➕ Add New Customer...
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <label className="block text-xs font-bold text-slate-700 mt-4 mb-1">
              Challan Number <span className="text-slate-400 font-normal">(Auto if blank)</span>
            </label>
            <input
              type="text"
              placeholder="e.g. DC-26-27/00001"
              value={challanNumber}
              onChange={(e) => setChallanNumber(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-blue-900"
            />

            {selectedCustomer && (
              <div className="mt-3 p-3 bg-amber-50/60 border border-amber-200/80 rounded-lg text-xs space-y-1">
                <p className="font-bold text-slate-900">{selectedCustomer.name}</p>
                <p className="text-[11px] text-slate-600">{selectedCustomer.billingAddress}</p>
                <p className="text-[11px] text-slate-600">Phone: {selectedCustomer.phone}</p>
                <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 mt-1">
                  Non-GST Dispatch Challan
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Challan Date *</label>
            <input
              type="date"
              value={challanDate}
              onChange={(e) => setChallanDate(e.target.value)}
              required
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
            />

            <label className="block text-xs font-bold text-slate-700 mt-4 mb-1">Vehicle Number</label>
            <input
              type="text"
              placeholder="e.g. TN 37 AB 1234"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
            />

            <div className="grid grid-cols-2 gap-2 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PO / Ref No.</label>
                <input
                  type="text"
                  placeholder="PO-2026-99"
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PO Date</label>
                <input
                  type="date"
                  value={poDate}
                  onChange={(e) => setPoDate(e.target.value)}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Transporter / Mode</label>
            <input
              type="text"
              placeholder="e.g. Self / Local Tempo / Lorry"
              value={transporter}
              onChange={(e) => setTransporter(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg mb-3"
            />

            <label className="block text-xs font-bold text-slate-700 mb-1">Challan Purpose</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold mb-3"
            >
              <option value="SUPPLY">Supply of Goods</option>
              <option value="JOB_WORK">Job Work / Processing</option>
              <option value="TRANSFER">Material Transfer</option>
              <option value="SAMPLE">Sample / Inspection</option>
              <option value="RETURNABLE">Returnable Basis</option>
            </select>

            <label className="block text-xs font-bold text-slate-700 mb-1">
              Shipping / Delivery Address <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              rows={2}
              placeholder="Leave blank if same as billing address"
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white mb-3"
            />

            <label className="block text-xs font-bold text-slate-700 mb-1">Dispatch Remarks</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white"
            />
          </div>
        </div>

        {/* Line Items Table (Non-GST) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex justify-between items-center border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Dispatched Items (Non-GST — Zero Tax)</h3>
            <button
              type="button"
              onClick={() => {
                setActiveProductRowIndex(lineItems.length - 1 >= 0 ? lineItems.length - 1 : 0);
                setIsProductModalOpen(true);
              }}
              className="text-xs font-bold text-emerald-600 hover:text-emerald-800 flex items-center gap-1 hover:underline cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" /> + Add Product
            </button>
          </div>

          <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[760px]">
            <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
              <tr>
                <th className="p-2 w-10">#</th>
                <th className="p-2 w-64">Item / Product</th>
                <th className="p-2">Description (Printable)</th>
                <th className="p-2 w-20">Qty</th>
                <th className="p-2 w-28">Unit</th>
                <th className="p-2 w-28 text-right">Rate (₹)</th>
                <th className="p-2 w-28 text-right">Amount (₹)</th>
                <th className="p-2 w-10 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {lineItems.map((item, idx) => {
                const lineAmount = (Number(item.quantity) || 0) * (Number(item.rate) || 0);
                return (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="p-2 font-bold text-slate-400">{idx + 1}</td>
                    <td className="p-2">
                      <select
                        value={item.itemId}
                        onChange={(e) => {
                          if (e.target.value === '__ADD_NEW_PRODUCT__') {
                            setActiveProductRowIndex(idx);
                            setIsProductModalOpen(true);
                          } else {
                            handleItemSelect(idx, e.target.value);
                          }
                        }}
                        required
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-semibold"
                      >
                        <option value="">-- Choose Product --</option>
                        <option value="__ADD_NEW_PRODUCT__" className="font-bold text-emerald-600 bg-emerald-50">
                          ➕ Add New Product...
                        </option>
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
                        value={item.description}
                        onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                        placeholder="Item description"
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded"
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
                        min="0"
                        value={item.rate}
                        onChange={(e) => handleLineChange(idx, 'rate', parseFloat(e.target.value) || 0)}
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded font-mono text-right"
                      />
                    </td>
                    <td className="p-2 text-right font-mono font-bold text-slate-900">
                      ₹{lineAmount.toFixed(2)}
                    </td>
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
          </div>

          <button
            type="button"
            onClick={addLine}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-md transition-all"
          >
            <Plus className="w-4 h-4" /> Add Item Row
          </button>

          {/* Summary Box (Strictly Non-GST) */}
          <div className="border-t border-slate-200 pt-4 flex justify-end">
            <div className="w-full sm:w-80 bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Total Items:</span>
                <span className="font-mono font-semibold">{lineItems.length}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total Quantity:</span>
                <span className="font-mono font-semibold">{totalQty}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>GST / Tax:</span>
                <span className="font-mono font-semibold">NIL (Non-GST)</span>
              </div>
              <div className="border-t border-slate-300 pt-2 flex justify-between text-sm font-extrabold text-slate-900">
                <span>Total Challan Amount:</span>
                <span className="font-mono">₹{totalAmount.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </form>

      <QuickAddCustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onCustomerCreated={handleCustomerCreated}
      />
      <QuickAddProductModal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        onProductCreated={handleProductCreated}
      />
    </>
  );
}

export default function NewDeliveryChallanPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-slate-400 text-xs">Loading delivery challan form...</div>}>
      <DeliveryChallanFormContent />
    </Suspense>
  );
}
