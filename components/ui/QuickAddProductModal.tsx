'use client';

import React, { useState } from 'react';
import { X, PackagePlus, Tag, DollarSign, Layers } from 'lucide-react';
import { notifyDataChanged } from '@/lib/useLiveSync';

interface QuickAddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductCreated: (product: any) => void;
}

export default function QuickAddProductModal({
  isOpen,
  onClose,
  onProductCreated,
}: QuickAddProductModalProps) {
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    itemCode: '',
    sku: '',
    itemType: 'GOODS',
    purchasePrice: '400',
    salesPrice: '550',
    reorderLevel: '20',
    openingStock: '50',
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert('Product Name is required');
      return;
    }

    setSaving(true);
    try {
      const salesPriceNum = parseFloat(formData.salesPrice || '0') || 0;
      const computedPurchasePrice = (salesPriceNum * 0.85).toString();

      const payload = {
        ...formData,
        purchasePrice: computedPurchasePrice,
      };

      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json()
        : { success: false, error: `Server returned HTTP ${res.status}` };
      if (res.ok && data.success && data.item) {
        notifyDataChanged('items');
        // Prepare item object with unit and currentStock for select display
        const newItem = {
          ...data.item,
          currentStock: Number(formData.openingStock) || 0,
          unit: { symbol: 'pcs' },
          gstRate: { rate: 18, name: '18%' },
          hsnCode: { code: '7208' },
        };
        onProductCreated(newItem);
        onClose();
        // Reset form
        setFormData({
          name: '',
          itemCode: '',
          sku: '',
          itemType: 'GOODS',
          purchasePrice: '400',
          salesPrice: '550',
          reorderLevel: '20',
          openingStock: '50',
        });
      } else {
        alert(data.error || 'Failed to create product');
      }
    } catch (err: any) {
      alert(err.message || 'Error creating product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600/30 rounded-lg text-emerald-400 border border-emerald-500/30">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Quick Add Product / Service</h3>
              <p className="text-[11px] text-slate-400">Add new product to master inventory list</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Product / Item Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Mild Steel Sheet 2mm (HR)"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Item Code / SKU <span className="text-slate-400 font-normal">(Auto if blank)</span></label>
              <input
                type="text"
                placeholder="ITEM-009"
                value={formData.itemCode}
                onChange={(e) => setFormData({ ...formData, itemCode: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono uppercase"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Item Type</label>
              <select
                value={formData.itemType}
                onChange={(e) => setFormData({ ...formData, itemType: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
              >
                <option value="GOODS">GOODS (Physical Stock)</option>
                <option value="SERVICES">SERVICES (No Stock)</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block font-bold text-slate-700 mb-1">Sales Selling Price (₹) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.salesPrice}
                onChange={(e) => setFormData({ ...formData, salesPrice: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Initial Opening Stock</label>
              <input
                type="number"
                value={formData.openingStock}
                onChange={(e) => setFormData({ ...formData, openingStock: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-blue-700"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Reorder Level Alert</label>
              <input
                type="number"
                value={formData.reorderLevel}
                onChange={(e) => setFormData({ ...formData, reorderLevel: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-md shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Adding Product...' : 'Save & Select Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
