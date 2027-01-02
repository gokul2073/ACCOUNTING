'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, Save, ArrowLeft, UserPlus, PackagePlus } from 'lucide-react';
import { INDIAN_STATES, computeGstDocument, resolveStateInfo } from '@/modules/gst/engine';
import QuickAddCustomerModal from '@/components/ui/QuickAddCustomerModal';
import QuickAddProductModal from '@/components/ui/QuickAddProductModal';
import { notifyDataChanged } from '@/lib/useLiveSync';

export default function NewQuotationPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<any[]>([]);
  const [itemsMaster, setItemsMaster] = useState<any[]>([]);
  const [companyState, setCompanyState] = useState<{ state: string; stateCode: string }>({ state: '', stateCode: '' });

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [customerState, setCustomerState] = useState('');
  const [customerStateCode, setCustomerStateCode] = useState('');
  const [quotationDate, setQuotationDate] = useState(new Date().toISOString().split('T')[0]);
  const [validUntil, setValidUntil] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
  );
  const [deliveryDays, setDeliveryDays] = useState<string>('2');
  const [salesperson, setSalesperson] = useState('Rajesh Sharma');
  const [reference, setReference] = useState('');
  const [terms, setTerms] = useState('Valid for 30 days. Payment terms as agreed.');
  const [notes, setNotes] = useState('Thank you for your business inquiry.');

  const [lineItems, setLineItems] = useState<any[]>([
    { itemId: '', itemCode: '', description: '', hsnCode: '7208', quantity: 1, unit: 'pcs', rate: 550, discount: 0, gstRate: 18 },
  ]);

  const [saving, setSaving] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [activeProductRowIndex, setActiveProductRowIndex] = useState<number>(0);

  useEffect(() => {
    fetch('/api/company')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.company) {
          const resolved = resolveStateInfo(d.company.state, d.company.stateCode);
          setCompanyState({ state: resolved.state || d.company.state || '', stateCode: resolved.stateCode || d.company.stateCode || '' });
        }
      });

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

  const handleCustomerCreated = (newCustomer: any) => {
    setCustomers((prev) => [...prev, newCustomer]);
    setSelectedCustomerId(newCustomer.id);
    setSelectedCustomer(newCustomer);
    const resolved = resolveStateInfo(newCustomer.state, newCustomer.stateCode);
    setCustomerState(resolved.state || newCustomer.state || '');
    setCustomerStateCode(resolved.stateCode || newCustomer.stateCode || '');
  };

  const handleProductCreated = (newProduct: any) => {
    setItemsMaster((prev) => [...prev, newProduct]);

    // Auto populate active line item row
    const updated = [...lineItems];
    const targetIdx = activeProductRowIndex < updated.length ? activeProductRowIndex : updated.length - 1;
    if (targetIdx >= 0 && updated[targetIdx]) {
      updated[targetIdx] = {
        ...updated[targetIdx],
        itemId: newProduct.id,
        itemCode: newProduct.itemCode,
        description: newProduct.name,
        hsnCode: newProduct.hsnCode?.code || '7208',
        unit: newProduct.unit?.symbol || 'pcs',
        rate: newProduct.salesPrice || 0,
        gstRate: newProduct.gstRate?.rate || 18,
      };
      setLineItems(updated);
    }
  };

  const handleCustomerChange = (id: string) => {
    setSelectedCustomerId(id);
    const found = customers.find((c) => c.id === id);
    setSelectedCustomer(found || null);
    if (found) {
      const resolved = resolveStateInfo(found.state, found.stateCode);
      setCustomerState(resolved.state || found.state || '');
      setCustomerStateCode(resolved.stateCode || found.stateCode || '');
    } else {
      setCustomerState('');
      setCustomerStateCode('');
    }
  };

  const handleBillingStateChange = (stateCode: string) => {
    const matched = INDIAN_STATES.find((s) => s.code === stateCode);
    if (matched) {
      setCustomerState(matched.name);
      setCustomerStateCode(matched.code);
    }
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
      rate: masterItem.salesPrice || 0,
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
  const effectiveCustomerState = customerStateCode || customerState || selectedCustomer?.stateCode || selectedCustomer?.state || effectiveCompanyState;

  const gstSummary = computeGstDocument({
    companyStateOrCode: effectiveCompanyState,
    partyStateOrCode: effectiveCustomerState,
    items: lineItems,
    discountMode: 'PER_UNIT',
  });

  const isInterState = gstSummary.isInterState;
  const subtotal = gstSummary.subtotal;
  const discountTotal = gstSummary.discountTotal;
  const taxableAmount = gstSummary.taxableAmount;
  const cgstTotal = gstSummary.cgstTotal;
  const sgstTotal = gstSummary.sgstTotal;
  const igstTotal = gstSummary.igstTotal;
  const grandTotal = gstSummary.grandTotal;

  const calculatedItems = gstSummary.lines.map((line) => ({
    ...line.raw,
    discount: line.discount,
    taxableValue: line.taxableValue,
    cgstAmount: line.cgstAmount,
    sgstAmount: line.sgstAmount,
    igstAmount: line.igstAmount,
    totalAmount: line.totalAmount,
  }));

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
      const res = await fetch('/api/sales/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomerId,
          customerState: customerState || selectedCustomer?.state || undefined,
          customerStateCode: customerStateCode || selectedCustomer?.stateCode || undefined,
          quotationDate,
          validUntil,
          deliveryDays: Math.max(1, parseInt(deliveryDays, 10) || 2),
          salesperson,
          reference,
          terms,
          notes,
          items: calculatedItems,
        }),
      });

      const data = await res.json();
      if (data.success) {
        notifyDataChanged('quotations');
        router.push('/sales/orders?tab=quotations');
      } else {
        alert(data.error || 'Failed to create quotation');
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="max-w-5xl mx-auto space-y-6 pb-12">
        {/* Header */}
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
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Create Sales Quotation</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Draft formal price quotation for customers with itemized GST breakdown.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-md shadow-blue-600/30 transition-all active:scale-95 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Quotation...' : 'Save & Issue Quotation'}</span>
          </button>
        </div>

        {/* Customer & Quotation Details */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-xs font-bold text-slate-700">Select Customer *</label>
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
                  {c.name} ({c.gstin || 'URP'})
                </option>
              ))}
            </select>
            {selectedCustomer && (
              <div className="mt-3 p-3 bg-blue-50/60 border border-blue-100 rounded-lg text-xs space-y-1.5">
                <p className="font-bold text-blue-950">{selectedCustomer.name}</p>
                <p className="text-[11px] text-slate-600">GSTIN: {selectedCustomer.gstin || 'URP'}</p>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">
                    Customer Billing State
                  </label>
                  <select
                    value={customerStateCode}
                    onChange={(e) => handleBillingStateChange(e.target.value)}
                    className="w-full text-[11px] p-1.5 bg-white border border-blue-200 rounded font-semibold text-slate-800"
                  >
                    <option value="">-- Select State --</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <span
                  className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded mt-1 ${isInterState
                    ? 'bg-purple-100 text-purple-800 border border-purple-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}
                >
                  {isInterState ? 'Inter-State (IGST Applicable)' : 'Intra-State (CGST + SGST)'}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Quotation Date *</label>
            <input
              type="date"
              value={quotationDate}
              onChange={(e) => setQuotationDate(e.target.value)}
              required
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
            />

            <label className="block text-xs font-bold text-slate-700 mt-4 mb-1">Valid Until Date *</label>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              required
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
            />

            <label className="block text-xs font-bold text-slate-700 mt-4 mb-1">Delivery Within (Days) *</label>
            <input
              type="number"
              min="1"
              step="1"
              value={deliveryDays}
              onChange={(e) => setDeliveryDays(e.target.value)}
              required
              placeholder="e.g. 2"
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Salesperson / Reference</label>
            <input
              type="text"
              placeholder="Salesperson name"
              value={salesperson}
              onChange={(e) => setSalesperson(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg mb-3"
            />
            <input
              type="text"
              placeholder="Customer Enquiry / Ref No."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {/* Line Items Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex justify-between items-center border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">Line Items & Pricing</h3>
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
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
              <tr>
                <th className="p-2 w-10">#</th>
                <th className="p-2 w-56">Item / Product</th>
                <th className="p-2 w-16">HSN</th>
                <th className="p-2 w-16">Qty</th>
                <th className="p-2 w-24">Unit</th>
                <th className="p-2 w-24">Rate (₹)</th>
                <th className="p-2 w-24">Disc/Pc (₹)</th>
                <th className="p-2 w-20">GST %</th>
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
                      <input
                        type="number"
                        step="0.01"
                        value={item.discount}
                        onChange={(e) => handleLineChange(idx, 'discount', parseFloat(e.target.value) || 0)}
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
            <Plus className="w-4 h-4" /> Add Item Row
          </button>

          {/* Summary Box */}
          <div className="border-t border-slate-200 pt-4 flex justify-end">
            <div className="w-80 bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono font-semibold">₹{subtotal.toFixed(2)}</span>
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Discount (-):</span>
                  <span className="font-mono font-semibold">-₹{discountTotal.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-900 font-bold border-t border-b border-slate-200 py-1">
                <span>Taxable Amount:</span>
                <span className="font-mono font-semibold">₹{taxableAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>CGST:</span>
                <span className={`font-mono ${isInterState ? 'text-slate-400' : 'font-semibold text-slate-800'}`}>
                  ₹{cgstTotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST:</span>
                <span className={`font-mono ${isInterState ? 'text-slate-400' : 'font-semibold text-slate-800'}`}>
                  ₹{sgstTotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>IGST:</span>
                <span className={`font-mono ${!isInterState ? 'text-slate-400' : 'font-semibold text-slate-800'}`}>
                  ₹{igstTotal.toFixed(2)}
                </span>
              </div>
              <div className="border-t border-slate-300 pt-2 flex justify-between text-sm font-extrabold text-blue-950">
                <span>Grand Total:</span>
                <span className="font-mono">₹{grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Quick Add Modals */}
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
