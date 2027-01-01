'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Printer, Download, X, Truck, FolderCheck, Trash2, Edit3 } from 'lucide-react';
import { exportPdfFromElement } from '@/lib/pdfGenerator';
import {
  arePageRangesEqual,
  estimateInvoicePageRanges,
  getInvoiceDensity,
  packPagesByMeasuredHeights,
  type PageRange,
} from '@/lib/invoicePagination';

export interface DeliveryChallanPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  challan: any;
  onDeleteSuccess?: () => void;
}

function numberToWordsINR(num: number): string {
  if (!num || isNaN(num)) return 'zero rupees only';

  const a = [
    '', 'one ', 'two ', 'three ', 'four ', 'five ', 'six ', 'seven ', 'eight ', 'nine ', 'ten ',
    'eleven ', 'twelve ', 'thirteen ', 'fourteen ', 'fifteen ', 'sixteen ', 'seventeen ', 'eighteen ', 'nineteen ',
  ];
  const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  const inWords = (n: number): string => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : ' ');
    if (n < 1000) return a[Math.floor(n / 100)] + 'hundred ' + (n % 100 ? 'and ' + inWords(n % 100) : '');
    if (n < 100000) return inWords(Math.floor(n / 1000)) + 'thousand ' + (n % 1000 ? inWords(n % 1000) : '');
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + 'lakh ' + (n % 100000 ? inWords(n % 100000) : '');
    return inWords(Math.floor(n / 10000000)) + 'crore ' + (n % 10000000 ? inWords(n % 10000000) : '');
  };

  const integerPart = Math.floor(num);
  const decimalPart = Math.round((num - integerPart) * 100);

  let str = inWords(integerPart).trim();
  if (decimalPart > 0) {
    str += ' and ' + inWords(decimalPart).trim() + ' paise';
  }
  return str;
}

const REASON_LABELS: Record<string, string> = {
  SUPPLY: 'Supply of Goods',
  JOB_WORK: 'Job Work / Processing',
  TRANSFER: 'Material Transfer',
  SAMPLE: 'Sample / Inspection',
  RETURNABLE: 'Returnable Basis',
};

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

export default function DeliveryChallanPdfModal({
  isOpen,
  onClose,
  challan: initialChallan,
  onDeleteSuccess,
}: DeliveryChallanPdfModalProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [challan, setChallan] = useState<any>(initialChallan);
  const [savingPdf, setSavingPdf] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editingNo, setEditingNo] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [measuredPages, setMeasuredPages] = useState<{ key: string; ranges: PageRange[] } | null>(null);
  const measureAttemptsRef = useRef<{ key: string; count: number }>({ key: '', count: 0 });

  React.useEffect(() => {
    setChallan(initialChallan);
  }, [initialChallan]);

  const challanItems = useMemo(() => challan?.items || [], [challan]);

  const billingAddr = (challan?.customer?.billingAddress || '').trim();
  const shippingAddr = (challan?.shippingAddress || '').trim();
  const hasShippingAddress = Boolean(
    shippingAddr && shippingAddr.toLowerCase() !== billingAddr.toLowerCase()
  );

  const layoutKey = `${challan?.id || 'dc'}-${challanItems.length}-${hasShippingAddress}`;

  const estimatedRanges = useMemo(
    () =>
      estimateInvoicePageRanges(challanItems, {
        hasShippingAddress,
        hasDiscount: false,
        hasRoundOff: false,
      }),
    [challanItems, hasShippingAddress]
  );

  const activeRanges =
    measuredPages && measuredPages.key === layoutKey ? measuredPages.ranges : estimatedRanges;

  useLayoutEffect(() => {
    if (!isOpen || !challan || !printRef.current) return;

    if (measureAttemptsRef.current.key !== layoutKey) {
      measureAttemptsRef.current = { key: layoutKey, count: 0 };
    }
    if (measureAttemptsRef.current.count >= 3) return;

    const container = printRef.current;
    const firstBox = container.querySelector<HTMLElement>('[data-page-box="0"]');
    const firstTopEl = container.querySelector<HTMLElement>('[data-first-top]');
    const summaryEl = container.querySelector<HTMLElement>('[data-summary-footer]');
    if (!firstBox || !firstTopEl || !summaryEl) return;

    const contTopEl = container.querySelector<HTMLElement>('[data-cont-top]');
    const contBarEl = container.querySelector<HTMLElement>('[data-cont-bar]');
    const rowEls = Array.from(container.querySelectorAll<HTMLElement>('[data-item-index]'));

    if (rowEls.length !== challanItems.length || challanItems.length === 0) return;

    const rowHeights = new Array<number>(challanItems.length).fill(24);
    for (const rowEl of rowEls) {
      const idx = Number(rowEl.dataset.itemIndex);
      if (!Number.isNaN(idx) && idx >= 0 && idx < challanItems.length) {
        rowHeights[idx] = Math.ceil(rowEl.getBoundingClientRect().height);
      }
    }

    const nextRanges = packPagesByMeasuredHeights({
      pageInnerHeight: firstBox.clientHeight,
      firstPageTopHeight: Math.ceil(firstTopEl.getBoundingClientRect().height),
      continuationTopHeight: contTopEl ? Math.ceil(contTopEl.getBoundingClientRect().height) : 148,
      summaryFooterHeight: Math.ceil(summaryEl.getBoundingClientRect().height),
      continuedBarHeight: contBarEl ? Math.ceil(contBarEl.getBoundingClientRect().height) : 36,
      rowHeights,
      safetyBuffer: 10,
    });

    if (!arePageRangesEqual(activeRanges, nextRanges)) {
      measureAttemptsRef.current.count += 1;
      setMeasuredPages({ key: layoutKey, ranges: nextRanges });
    }
  }, [isOpen, challan, layoutKey, challanItems.length, activeRanges]);

  if (!isOpen || !challan) return null;

  const companyName = challan.company?.name || 'BALAJI CONVEYORS';
  const companyAddress =
    challan.company?.address || '504/4 Chinnaelasagiri, Balaji nagar, Sipcot, Hosur - 635 126.';
  const companyPhone = challan.company?.phone || '9791525307, 8870864617';
  const companyEmail = challan.company?.email || 'balajiconveyors2464@gmail.com';

  const handlePrint = () => {
    window.print();
  };

  const handleSaveAndDownloadPdf = async () => {
    if (!printRef.current) return;
    setSavingPdf(true);
    setSaveStatus(null);
    try {
      const docNo = challan.challanNumber || 'DeliveryChallan';
      const result = await exportPdfFromElement(printRef.current, docNo, companyName);
      setSaveStatus(result.message);
    } catch (err: any) {
      console.error('PDF export error:', err);
      setSaveStatus(`Failed to generate PDF: ${err.message || 'Unknown error'}`);
    } finally {
      setSavingPdf(false);
    }
  };

  const handleEditChallanNumber = async () => {
    const newNo = window.prompt('Enter new Delivery Challan Number:', challan.challanNumber);
    if (!newNo || newNo.trim() === '' || newNo.trim() === challan.challanNumber) return;

    setEditingNo(true);
    try {
      const res = await fetch(`/api/sales/challans/${challan.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challanNumber: newNo.trim() }),
      });
      const data = await safeJsonParse(res);
      if (data.success) {
        setChallan({ ...challan, challanNumber: newNo.trim() });
        setSaveStatus(`Delivery Challan number updated to ${newNo.trim()}`);
        if (onDeleteSuccess) onDeleteSuccess();
      } else {
        alert(`Failed to update challan number: ${data.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      alert(`Update failed: ${err.message || 'Network error'}`);
    } finally {
      setEditingNo(false);
    }
  };

  const handleDeleteChallan = async () => {
    if (!challan?.id) return;
    const confirmDelete = window.confirm(
      `Are you sure you want to delete Delivery Challan ${challan.challanNumber}? This action cannot be undone.`
    );
    if (!confirmDelete) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/sales/challans/${challan.id}`, { method: 'DELETE' });
      const data = await safeJsonParse(res);
      if (data.success) {
        onClose();
        if (onDeleteSuccess) onDeleteSuccess();
      } else {
        alert(`Failed to delete delivery challan: ${data.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      alert(`Delete failed: ${err.message || 'Network error'}`);
    } finally {
      setDeleting(false);
    }
  };

  const challanDateStr = challan.challanDate
    ? new Date(challan.challanDate)
        .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        .replace(/ /g, '-')
    : '';

  const poDateStr = challan.poDate
    ? new Date(challan.poDate)
        .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        .replace(/ /g, '-')
    : '';

  const totalQty = challanItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
  const totalValue = Number(
    (challan.totalAmount !== undefined
      ? challan.totalAmount
      : challanItems.reduce(
          (sum: number, item: any) =>
            sum + (item.amount !== undefined ? Number(item.amount) : (Number(item.quantity) || 0) * (Number(item.rate) || 0)),
          0
        )
    ).toFixed(2)
  );

  const density = getInvoiceDensity(challanItems.length);
  const rowCellPad =
    density === 'normal' ? 'px-2 py-1.5' : density === 'compact' ? 'px-1.5 py-1' : 'px-1.5 py-0.5';
  const tableTextClass =
    density === 'normal'
      ? 'text-[11px]'
      : density === 'compact'
      ? 'text-[10.5px] leading-tight'
      : 'text-[10px] leading-[1.2]';

  const pages = activeRanges.map((range) => challanItems.slice(range.start, range.end));
  const pageStartIndices = activeRanges.map((range) => range.start);
  const reasonLabel = REASON_LABELS[challan.reason || 'SUPPLY'] || challan.reason || 'Supply of Goods';

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto no-print-backdrop">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[95vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Top Actions Header */}
        <div className="px-3 sm:px-6 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 no-print">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Truck className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-sm tracking-tight">Delivery Challan Preview (Non-GST)</h3>
            <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-mono font-bold">
              {challan.challanNumber}
            </span>
            {pages.length > 1 && (
              <span className="text-xs bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded font-mono font-bold">
                {pages.length} Pages
              </span>
            )}
            <button
              onClick={handleEditChallanNumber}
              disabled={editingNo}
              className="p-1 hover:bg-slate-800 text-blue-300 hover:text-white rounded transition-all cursor-pointer"
              title="Edit Challan Number"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              onClick={handleSaveAndDownloadPdf}
              disabled={savingPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-md shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{savingPdf ? 'Saving PDF...' : 'Download & Save PDF'}</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-md shadow-sm transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>
            <button
              onClick={handleDeleteChallan}
              disabled={deleting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-md shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              title="Delete Challan"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-all cursor-pointer ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {saveStatus && (
          <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 px-6 py-2 text-xs flex items-center gap-2 no-print">
            <FolderCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="truncate font-mono">{saveStatus}</span>
          </div>
        )}

        {/* Printable Delivery Challan Container */}
        <div className="flex-1 overflow-auto p-3 sm:p-6 bg-slate-200 printable-invoice-wrapper flex flex-col items-start lg:items-center gap-6 sm:gap-8">
          <div className="flex flex-col gap-6 sm:gap-8 items-start lg:items-center min-w-fit mx-auto" ref={printRef}>
            {pages.map((pageItems, pageIdx) => {
              const isFirstPage = pageIdx === 0;
              const isLastPage = pageIdx === pages.length - 1;
              const startIdx = pageStartIndices[pageIdx];

              return (
                <div
                  key={pageIdx}
                  className="bg-white text-black font-sans text-xs printable-invoice flex flex-col justify-between shadow-2xl p-[6mm] box-border"
                  style={{
                    width: '210mm',
                    minHeight: '296.5mm',
                    height: '296.5mm',
                    boxSizing: 'border-box',
                    pageBreakAfter: pageIdx < pages.length - 1 ? 'always' : 'auto',
                    breakAfter: pageIdx < pages.length - 1 ? 'page' : 'auto',
                  }}
                >
                  {/* Inner solid black border box */}
                  <div
                    data-page-box={pageIdx}
                    className="border-2 border-black flex-1 flex flex-col justify-between box-border overflow-hidden"
                  >
                    <div>
                      {isFirstPage ? (
                        <div data-first-top>
                          {/* Company Header Bar (Non-GST) */}
                          <div className="grid grid-cols-12 border-b-2 border-black bg-slate-50/80">
                            <div className="col-span-3 p-2 text-[9.5px] leading-tight font-bold border-r-2 border-black flex flex-col justify-center">
                              <p className="text-slate-700">
                                DOCUMENT : <span className="font-extrabold text-black">NON-GST BILL</span>
                              </p>
                              <p className="mt-1 text-slate-700">
                                STATUS : <span className="font-extrabold text-black">{challan.status || 'DELIVERED'}</span>
                              </p>
                            </div>
                            <div className="col-span-6 p-1.5 text-center flex flex-col items-center justify-center">
                              <h1 className="text-2xl font-black uppercase tracking-wider font-serif text-black leading-tight">
                                {companyName}
                              </h1>
                              <p className="text-[9.5px] font-semibold text-slate-700 tracking-tight">
                                Manufacturers of Conveyors &amp; Automation Systems
                              </p>
                              <p className="text-[9.5px] font-medium text-slate-800 mt-0.5">{companyAddress}</p>
                              <div className="mt-1 px-6 py-0.5 bg-black text-white font-black text-xs tracking-widest uppercase rounded-sm shadow-sm">
                                DELIVERY CHALLAN
                              </div>
                            </div>
                            <div className="col-span-3 p-2 text-right text-[9.5px] leading-tight font-bold border-l-2 border-black flex flex-col justify-center">
                              <p className="text-slate-700">
                                Phone: <span className="font-mono font-extrabold text-black">{companyPhone}</span>
                              </p>
                              <p className="mt-1 text-slate-700 truncate">
                                <span className="font-medium text-black">{companyEmail}</span>
                              </p>
                            </div>
                          </div>

                          {/* Consignee / Address Details & Dispatch Metadata */}
                          <div className="grid grid-cols-12 border-b-2 border-black">
                            {hasShippingAddress ? (
                              <div className="col-span-7 border-r-2 border-black grid grid-cols-2">
                                <div className="border-r border-black flex flex-col">
                                  <div className="bg-slate-100 border-b border-black px-2 py-0.5 font-extrabold text-[9.5px] tracking-wider uppercase text-slate-900">
                                    BILLING ADDRESS
                                  </div>
                                  <div className="p-2 text-[10px] leading-snug space-y-0.5 flex-1">
                                    <p>
                                      <span className="font-bold text-slate-600">NAME : </span>
                                      <strong className="font-black text-black uppercase text-[10.5px]">
                                        {challan.customer?.name}
                                      </strong>
                                    </p>
                                    <p className="font-medium text-slate-800 break-words">{billingAddr}</p>
                                    {challan.customer?.phone && (
                                      <p className="font-bold text-black pt-0.5">
                                        Phone : <span className="font-mono">{challan.customer.phone}</span>
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex flex-col">
                                  <div className="bg-slate-100 border-b border-black px-2 py-0.5 font-extrabold text-[9.5px] tracking-wider uppercase text-slate-900">
                                    SHIPPING / DELIVERY ADDRESS
                                  </div>
                                  <div className="p-2 text-[10px] leading-snug space-y-0.5 flex-1">
                                    <p>
                                      <span className="font-bold text-slate-600">NAME : </span>
                                      <strong className="font-black text-black uppercase text-[10.5px]">
                                        {challan.customer?.name}
                                      </strong>
                                    </p>
                                    <p className="font-medium text-slate-800 break-words">{shippingAddr}</p>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="col-span-7 border-r-2 border-black p-0 flex flex-col justify-between">
                                <div className="bg-slate-100 border-b-2 border-black px-2.5 py-0.5 font-extrabold text-[10px] tracking-wider uppercase text-slate-900">
                                  CONSIGNEE / DELIVER TO
                                </div>
                                <div className="p-2 text-[10.5px] leading-snug space-y-0.5 flex-1">
                                  <p>
                                    <span className="font-bold text-slate-600">NAME : </span>
                                    <strong className="font-black text-black uppercase text-xs">
                                      {challan.customer?.name}
                                    </strong>
                                  </p>
                                  <p className="text-[10.5px] font-medium text-slate-800 break-words">
                                    {billingAddr}
                                  </p>
                                  {challan.customer?.phone && (
                                    <p className="text-[10.5px] font-bold text-black pt-0.5">
                                      Phone : <span className="font-mono font-extrabold">{challan.customer.phone}</span>
                                    </p>
                                  )}
                                  {challan.customer?.state && (
                                    <p className="text-[10.5px] font-bold text-black">
                                      State : {challan.customer.state}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Dispatch Metadata Grid */}
                            <div className="col-span-5 p-0 text-[10px] font-semibold flex flex-col justify-between">
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-4 px-1.5 py-1 border-r border-black font-bold bg-slate-50">CHALLAN NO:</div>
                                <div className="col-span-3 px-1 py-1 border-r border-black font-mono font-black text-center text-blue-900">
                                  {challan.challanNumber}
                                </div>
                                <div className="col-span-2 px-1 py-1 border-r border-black font-bold text-center bg-slate-50">DATE</div>
                                <div className="col-span-3 px-1 py-1 font-mono font-bold text-center">{challanDateStr}</div>
                              </div>
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-4 px-1.5 py-1 border-r border-black font-bold bg-slate-50">PO / Ref No:</div>
                                <div className="col-span-3 px-1 py-1 border-r border-black font-mono font-bold text-center">
                                  {challan.poNumber || ''}
                                </div>
                                <div className="col-span-2 px-1 py-1 border-r border-black font-bold text-center bg-slate-50">DATE</div>
                                <div className="col-span-3 px-1 py-1 font-mono text-center">{poDateStr}</div>
                              </div>
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-4 px-1.5 py-1 border-r border-black font-bold bg-slate-50">Vehicle No:</div>
                                <div className="col-span-8 px-1.5 py-1 font-mono font-extrabold text-slate-900">
                                  {challan.vehicleNumber || ''}
                                </div>
                              </div>
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-4 px-1.5 py-1 border-r border-black font-bold bg-slate-50">Transporter:</div>
                                <div className="col-span-8 px-1.5 py-1 font-bold">{challan.transporter || ''}</div>
                              </div>
                              <div className="grid grid-cols-12">
                                <div className="col-span-4 px-1.5 py-1 border-r border-black font-bold bg-slate-50">Purpose:</div>
                                <div className="col-span-8 px-1.5 py-1 font-bold text-slate-800">{reasonLabel}</div>
                              </div>
                            </div>
                          </div>

                          {/* Items Table Header (Non-GST: No HSN/GST columns) */}
                          <table className="w-full text-xs border-collapse table-fixed">
                            <colgroup>
                              <col className="w-8" />
                              <col />
                              <col className="w-24" />
                              <col className="w-24" />
                              <col className="w-28" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-100 font-black text-[10px] text-center border-b-2 border-black uppercase tracking-wider">
                                <th className="py-1 px-1.5 border-r border-black">#</th>
                                <th className="py-1 px-1.5 border-r border-black text-left">Description of Goods</th>
                                <th className="py-1 px-1.5 border-r border-black">Quantity</th>
                                <th className="py-1 px-1.5 border-r border-black text-right">Rate (₹)</th>
                                <th className="py-1 px-1.5 text-right">Amount (₹)</th>
                              </tr>
                            </thead>
                          </table>
                        </div>
                      ) : (
                        <div data-cont-top>
                          {/* Continuation Header */}
                          <div className="grid grid-cols-12 border-b-2 border-black bg-slate-50/80">
                            <div className="col-span-3 p-1.5 text-[9.5px] leading-tight font-bold border-r-2 border-black flex flex-col justify-center">
                              <p className="text-slate-700">DOCUMENT : <span className="font-extrabold text-black">NON-GST BILL</span></p>
                              <p className="mt-0.5 text-slate-700">PURPOSE : <span className="font-extrabold text-black">{reasonLabel}</span></p>
                            </div>
                            <div className="col-span-6 p-1.5 text-center flex flex-col items-center justify-center">
                              <h1 className="text-xl font-black uppercase tracking-wider font-serif text-black leading-tight">{companyName}</h1>
                              <p className="text-[9px] font-medium text-slate-800">{companyAddress}</p>
                              <div className="mt-1 px-5 py-0.5 bg-black text-white font-black text-[10.5px] tracking-widest uppercase rounded-sm shadow-sm">
                                DELIVERY CHALLAN — CONTINUATION SHEET
                              </div>
                            </div>
                            <div className="col-span-3 p-1.5 text-right text-[9.5px] leading-tight font-bold border-l-2 border-black flex flex-col justify-center">
                              <p className="text-slate-700">Phone: <span className="font-mono font-extrabold text-black">{companyPhone}</span></p>
                            </div>
                          </div>

                          {/* Continuation Reference Bar */}
                          <div className="grid grid-cols-12 border-b-2 border-black bg-slate-100 px-2 py-1.5 text-[10px] font-bold">
                            <div className="col-span-5 truncate">
                              CONSIGNEE : <span className="uppercase text-black font-extrabold">{challan.customer?.name}</span>
                            </div>
                            <div className="col-span-3 text-center">
                              CHALLAN NO : <span className="font-mono text-blue-900 font-extrabold">{challan.challanNumber}</span>
                            </div>
                            <div className="col-span-2 text-center">
                              DATE : <span className="font-mono">{challanDateStr}</span>
                            </div>
                            <div className="col-span-2 text-right">
                              PAGE : <span className="font-mono text-black">{pageIdx + 1} OF {pages.length}</span>
                            </div>
                          </div>

                          <table className="w-full text-xs border-collapse table-fixed">
                            <colgroup>
                              <col className="w-8" />
                              <col />
                              <col className="w-24" />
                              <col className="w-24" />
                              <col className="w-28" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-100 font-black text-[10px] text-center border-b-2 border-black uppercase tracking-wider">
                                <th className="py-1 px-1.5 border-r border-black">#</th>
                                <th className="py-1 px-1.5 border-r border-black text-left">Description of Goods</th>
                                <th className="py-1 px-1.5 border-r border-black">Quantity</th>
                                <th className="py-1 px-1.5 border-r border-black text-right">Rate (₹)</th>
                                <th className="py-1 px-1.5 text-right">Amount (₹)</th>
                              </tr>
                            </thead>
                          </table>
                        </div>
                      )}

                      {/* Items Table Body */}
                      <table className={`w-full ${tableTextClass} border-collapse border-b border-black table-fixed`}>
                        <colgroup>
                          <col className="w-8" />
                          <col />
                          <col className="w-24" />
                          <col className="w-24" />
                          <col className="w-28" />
                        </colgroup>
                        <tbody className="divide-y divide-black">
                          {pageItems.map((item: any, idx: number) => {
                            const globalIdx = startIdx + idx + 1;
                            const qty = Number(item.quantity) || 0;
                            const rate = Number(item.rate) || 0;
                            const amount = item.amount !== undefined ? Number(item.amount) : qty * rate;

                            return (
                              <tr
                                key={globalIdx}
                                data-item-index={globalIdx - 1}
                                className="text-center font-medium even:bg-slate-50/40 break-inside-avoid"
                              >
                                <td className={`${rowCellPad} border-r border-black text-center font-bold text-slate-700`}>
                                  {globalIdx}
                                </td>
                                <td className={`${rowCellPad} border-r border-black text-left font-bold text-slate-950 break-words`}>
                                  {item.description || item.item?.name}
                                </td>
                                <td className={`${rowCellPad} border-r border-black font-bold whitespace-nowrap`}>
                                  {qty} {item.unit || 'pcs'}
                                </td>
                                <td className={`${rowCellPad} border-r border-black font-mono text-right font-medium`}>
                                  {rate.toFixed(2)}
                                </td>
                                <td className={`${rowCellPad} font-mono text-right font-black text-black`}>
                                  {amount.toFixed(2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Bottom Section */}
                    <div>
                      {!isLastPage ? (
                        <div
                          data-cont-bar
                          className="border-t-2 border-black px-3 py-2 bg-slate-50 flex items-center justify-between text-[10.5px] font-bold"
                        >
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-black text-white text-[9.5px] font-mono font-extrabold uppercase rounded-sm">
                              CONTINUED
                            </span>
                            <span className="text-slate-800 font-extrabold uppercase tracking-wide">
                              Continued on Page {pageIdx + 2} of {pages.length}...
                            </span>
                          </div>
                          <div className="text-right text-[10px] font-mono text-slate-700 font-bold">
                            Page {pageIdx + 1} of {pages.length}
                          </div>
                        </div>
                      ) : (
                        <div data-summary-footer>
                          {/* Non-GST Summary & Remarks Section */}
                          <div className="grid grid-cols-12 border-t-2 border-b-2 border-black">
                            {/* Left Side: Dispatch Notes & Value in Words */}
                            <div className="col-span-7 border-r-2 border-black p-0 flex flex-col justify-between">
                              <div className="p-2 text-[10px] space-y-1 flex-1">
                                <p className="font-extrabold uppercase text-slate-800">DISPATCH REMARKS / INSTRUCTIONS :</p>
                                <p className="text-slate-800 font-medium leading-snug">
                                  {challan.remarks || 'Materials dispatched in good condition as per customer order.'}
                                </p>
                              </div>
                              <div className="px-2 py-1.5 text-[10px] bg-slate-50/50 border-t border-black">
                                <span className="font-extrabold uppercase text-slate-800">TOTAL VALUE IN WORDS : </span>
                                <span className="font-extrabold italic font-mono text-black uppercase">
                                  {totalValue > 0 ? numberToWordsINR(totalValue) : 'NOT FOR SALE / QUANTITY CHALLAN ONLY'}
                                </span>
                              </div>
                            </div>

                            {/* Right Side: Non-GST Totals */}
                            <div className="col-span-5 p-0 text-[10px] font-semibold">
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-6 px-1.5 py-1 border-r border-black font-bold uppercase bg-slate-50">TOTAL ITEMS</div>
                                <div className="col-span-6 px-1.5 py-1 text-right font-mono font-bold">{challanItems.length}</div>
                              </div>
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-6 px-1.5 py-1 border-r border-black font-bold uppercase bg-slate-50">TOTAL QUANTITY</div>
                                <div className="col-span-6 px-1.5 py-1 text-right font-mono font-bold">{totalQty}</div>
                              </div>
                              <div className="grid grid-cols-12 border-b border-black">
                                <div className="col-span-6 px-1.5 py-1 border-r border-black font-bold uppercase bg-slate-50">GST / TAX</div>
                                <div className="col-span-6 px-1.5 py-1 text-right font-mono text-slate-600 font-bold">NIL (NON-GST)</div>
                              </div>
                              <div className="grid grid-cols-12 bg-black text-white font-bold border-t-2 border-black">
                                <div className="col-span-6 px-1.5 py-1.5 border-r border-white font-black uppercase text-[11px] tracking-wider">
                                  TOTAL AMOUNT
                                </div>
                                <div className="col-span-6 px-1.5 py-1.5 text-right font-mono font-black text-[11px] text-amber-300">
                                  ₹{totalValue.toFixed(2)}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Non-GST Declaration */}
                          <div className="px-2 py-1.5 text-[8.5px] text-justify leading-tight border-b-2 border-black text-slate-800">
                            Certified that the goods mentioned above are dispatched under this Non-GST Delivery Challan. This document is a material dispatch challan / non-GST bill and not a GST Tax Invoice. Please verify item descriptions and quantities at the time of receipt. E.&amp;.O.E.
                          </div>

                          {/* Dual Signatory Box (Receiver + Authorized Signatory) */}
                          <div className="grid grid-cols-2 px-3 py-2 text-[10px]">
                            <div className="flex flex-col justify-between min-h-[78px] pr-4 border-r border-slate-300">
                              <div>
                                <p className="font-black uppercase text-[10.5px] text-black">Receiver&apos;s Acknowledgment</p>
                                <p className="text-[9px] text-slate-600">Received the above materials in good condition.</p>
                              </div>
                              <div className="my-3 border-b border-dashed border-black w-52 text-center text-[8.5px] text-slate-400 pb-0.5">
                                ( Receiver&apos;s Signature &amp; Stamp )
                              </div>
                              <div className="text-[8.5px] text-slate-500 font-mono">
                                Non-GST Delivery Challan (Page {pageIdx + 1} of {pages.length})
                              </div>
                            </div>
                            <div className="text-right flex flex-col justify-between items-end min-h-[78px] pl-4">
                              <p className="font-black uppercase text-[11px] text-black">For {companyName}</p>
                              <div className="my-3 border-b border-dashed border-black w-48 text-center text-[8.5px] text-slate-400 pb-0.5">
                                ( Stamp / Signature Space )
                              </div>
                              <p className="font-extrabold text-[10px] text-black">Authorized Signatory</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
