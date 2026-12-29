import { describe, test, expect } from 'vitest';
import {
  calculateGst,
  computeGstDocument,
  getGstRateLabels,
  isInterStateTransaction,
  resolveStateInfo,
} from '../modules/gst/engine';
import { validateBalancedJournal } from '../modules/accounting/engine';

describe('Indian Accounting & GST ERP System Unit Tests', () => {
  test('GST Calculation: Intra-state transaction (Same state -> CGST + SGST only)', () => {
    const res = calculateGst('33', '33', 10000, 18);
    expect(res.isInterState).toBe(false);
    expect(res.cgstRate).toBe(9);
    expect(res.sgstRate).toBe(9);
    expect(res.igstRate).toBe(0);
    expect(res.cgstAmount).toBe(900);
    expect(res.sgstAmount).toBe(900);
    expect(res.igstAmount).toBe(0);
    expect(res.totalTax).toBe(1800);
    expect(res.grandTotal).toBe(11800);
  });

  test('GST Calculation: Inter-state transaction (Different state -> IGST only)', () => {
    const res = calculateGst('33', '29', 10000, 18);
    expect(res.isInterState).toBe(true);
    expect(res.cgstRate).toBe(0);
    expect(res.sgstRate).toBe(0);
    expect(res.igstRate).toBe(18);
    expect(res.cgstAmount).toBe(0);
    expect(res.sgstAmount).toBe(0);
    expect(res.igstAmount).toBe(1800);
    expect(res.totalTax).toBe(1800);
    expect(res.grandTotal).toBe(11800);
  });

  test('State normalization & comparison works with state names, unpadded codes, and codes', () => {
    expect(isInterStateTransaction('33', 'Tamil Nadu')).toBe(false);
    expect(isInterStateTransaction('07', '7')).toBe(false);
    expect(isInterStateTransaction('Delhi', '33')).toBe(true);
    expect(resolveStateInfo('Maharashtra', undefined)).toEqual({ state: 'Maharashtra', stateCode: '27' });
    expect(resolveStateInfo(undefined, '7')).toEqual({ state: 'Delhi', stateCode: '07' });
  });

  test('Customer state changed after adding products recalculates GST automatically', () => {
    const items = [
      { quantity: 2, rate: 5000, discount: 0, gstRate: 18 },
    ];

    const intra = computeGstDocument({
      companyStateOrCode: '33',
      partyStateOrCode: '33',
      items,
    });
    expect(intra.isInterState).toBe(false);
    expect(intra.cgstTotal).toBe(900);
    expect(intra.sgstTotal).toBe(900);
    expect(intra.igstTotal).toBe(0);
    expect(intra.grandTotal).toBe(11800);

    const inter = computeGstDocument({
      companyStateOrCode: '33',
      partyStateOrCode: '27',
      items,
    });
    expect(inter.isInterState).toBe(true);
    expect(inter.cgstTotal).toBe(0);
    expect(inter.sgstTotal).toBe(0);
    expect(inter.igstTotal).toBe(1800);
    expect(inter.grandTotal).toBe(11800);
  });

  test('Multiple products with different GST rates (5%, 12%, 18%, 28%, 0%) calculate accurately', () => {
    const items = [
      { quantity: 1, rate: 1000, discount: 0, gstRate: 5 },
      { quantity: 1, rate: 1000, discount: 0, gstRate: 12 },
      { quantity: 1, rate: 1000, discount: 0, gstRate: 18 },
      { quantity: 1, rate: 1000, discount: 0, gstRate: 28 },
      { quantity: 1, rate: 1000, discount: 0, gstRate: 0 },
    ];

    const intra = computeGstDocument({
      companyStateOrCode: '27',
      partyStateOrCode: '27',
      items,
    });
    expect(intra.taxableAmount).toBe(5000);
    // 25 + 60 + 90 + 140 + 0 = 315 each for CGST & SGST
    expect(intra.cgstTotal).toBe(315);
    expect(intra.sgstTotal).toBe(315);
    expect(intra.igstTotal).toBe(0);
    expect(intra.grandTotal).toBe(5630);

    const labels = getGstRateLabels(items);
    expect(labels).toEqual({ cgstLabel: 'CGST', sgstLabel: 'SGST', igstLabel: 'IGST' });
    expect(getGstRateLabels([{ gstRate: 28 }])).toEqual({
      cgstLabel: 'CGST 14%',
      sgstLabel: 'SGST 14%',
      igstLabel: 'IGST 28%',
    });
  });

  test('Discount applied before GST calculation (both PER_UNIT and TOTAL modes)', () => {
    // 10 pcs @ 1200 with 200/pc discount => 12000 subtotal - 2000 discount = 10000 taxable @ 18%
    const perUnit = computeGstDocument({
      companyStateOrCode: '33',
      partyStateOrCode: '29',
      items: [{ quantity: 10, rate: 1200, discount: 200, gstRate: 18 }],
      discountMode: 'PER_UNIT',
    });
    expect(perUnit.subtotal).toBe(12000);
    expect(perUnit.discountTotal).toBe(2000);
    expect(perUnit.taxableAmount).toBe(10000);
    expect(perUnit.cgstTotal).toBe(0);
    expect(perUnit.sgstTotal).toBe(0);
    expect(perUnit.igstTotal).toBe(1800);
    expect(perUnit.grandTotal).toBe(11800);

    const totalDisc = computeGstDocument({
      companyStateOrCode: '33',
      partyStateOrCode: '33',
      items: [{ quantity: 10, rate: 1200, discount: 2000, gstRate: 18 }],
      discountMode: 'TOTAL',
    });
    expect(totalDisc.taxableAmount).toBe(10000);
    expect(totalDisc.cgstTotal).toBe(900);
    expect(totalDisc.sgstTotal).toBe(900);
    expect(totalDisc.igstTotal).toBe(0);
    expect(totalDisc.grandTotal).toBe(11800);
  });

  test('Double-Entry Accounting: Balanced Journal Entry validation (Debit == Credit)', () => {
    const lines = [
      { accountId: 'acc-ar', debit: 11800, credit: 0 },
      { accountId: 'acc-sales', debit: 0, credit: 10000 },
      { accountId: 'acc-output-cgst', debit: 0, credit: 900 },
      { accountId: 'acc-output-sgst', debit: 0, credit: 900 },
    ];
    const validation = validateBalancedJournal(lines);
    expect(validation.isValid).toBe(true);
    expect(validation.totalDebit).toBe(11800);
    expect(validation.totalCredit).toBe(11800);
    expect(validation.diff).toBe(0);
  });

  test('Double-Entry Accounting: Unbalanced Journal Entry should be rejected', () => {
    const lines = [
      { accountId: 'acc-ar', debit: 12000, credit: 0 },
      { accountId: 'acc-sales', debit: 0, credit: 10000 },
    ];
    const validation = validateBalancedJournal(lines);
    expect(validation.isValid).toBe(false);
    expect(validation.diff).toBe(2000);
  });
});
