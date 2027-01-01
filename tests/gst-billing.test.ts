import { describe, test, expect, vi, beforeEach } from 'vitest';

const state = {
  company: { id: 'comp-1', name: 'Test Corp', state: 'Karnataka', stateCode: '29' },
  customer: {
    id: 'cust-1',
    name: 'Acme Pvt Ltd',
    gstin: '29AAAAA0000A1Z5',
    billingAddress: '100 MG Road, Bengaluru',
    shippingAddress: null as string | null,
    state: 'Karnataka',
    stateCode: '29',
  },
  createdInvoice: null as any,
  updatedInvoice: null as any,
  createdChallan: null as any,
  gstUpdates: [] as any[],
  jeUpdates: [] as any[],
};

vi.mock('@/modules/company/numbering', () => ({
  getNextDocumentNumber: vi.fn(async () => 'INV-TEST-0001'),
}));

vi.mock('@/modules/inventory/engine', () => ({
  recordStockMovement: vi.fn(async () => {}),
}));

vi.mock('@/modules/accounting/engine', async () => {
  const actual = await vi.importActual<typeof import('../modules/accounting/engine')>(
    '../modules/accounting/engine'
  );
  return {
    ...actual,
    postSalesInvoiceAccounting: vi.fn(async () => ({ id: 'je-1' })),
  };
});

vi.mock('@/lib/db', () => {
  const tx = {
    salesInvoiceItem: {
      deleteMany: vi.fn(async () => ({})),
      createMany: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
    },
    salesInvoice: {
      update: vi.fn(async ({ data }: any) => {
        state.updatedInvoice = { ...state.createdInvoice, ...data };
        return state.updatedInvoice;
      }),
    },
    gstTransaction: {
      updateMany: vi.fn(async (args: any) => {
        state.gstUpdates.push(args.data);
        return { count: 1 };
      }),
    },
    journalEntry: {
      findFirst: vi.fn(async () => ({ id: 'je-1' })),
      update: vi.fn(async (args: any) => {
        state.jeUpdates.push(args.data);
        return { id: 'je-1' };
      }),
    },
    journalEntryLine: {
      deleteMany: vi.fn(async () => ({})),
    },
    deliveryChallanItem: {
      deleteMany: vi.fn(async () => ({})),
      createMany: vi.fn(async () => ({})),
    },
    deliveryChallan: {
      update: vi.fn(async ({ data }: any) => {
        state.createdChallan = { ...state.createdChallan, ...data };
        return state.createdChallan;
      }),
    },
  };

  return {
    db: {
      company: {
        findUnique: vi.fn(async () => state.company),
      },
      customer: {
        findUnique: vi.fn(async () => state.customer),
      },
      item: {
        findUnique: vi.fn(async () => ({ id: 'item-1', itemType: 'SERVICES' })),
      },
      salesInvoice: {
        create: vi.fn(async ({ data }: any) => {
          state.createdInvoice = {
            id: 'inv-1',
            ...data,
            items: (data.items?.create || []).map((it: any, idx: number) => ({
              id: `line-${idx}`,
              ...it,
            })),
            company: state.company,
            customer: state.customer,
          };
          return state.createdInvoice;
        }),
        findUnique: vi.fn(async () => state.createdInvoice),
      },
      gstTransaction: {
        create: vi.fn(async () => ({})),
      },
      deliveryChallan: {
        create: vi.fn(async ({ data }: any) => {
          state.createdChallan = {
            id: 'dc-1',
            ...data,
            items: (data.items?.create || []).map((it: any, idx: number) => ({
              id: `dc-line-${idx}`,
              ...it,
            })),
            company: state.company,
            customer: state.customer,
          };
          return state.createdChallan;
        }),
        findUnique: vi.fn(async () => state.createdChallan),
      },
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    },
  };
});

import {
  createSalesInvoice,
  updateSalesInvoice,
  createDeliveryChallan,
  updateDeliveryChallan,
} from '../modules/sales/pipeline';

describe('Sales Invoice Backend GST Authority & Edit Recalculation', () => {
  beforeEach(() => {
    state.company = { id: 'comp-1', name: 'Test Corp', state: 'Karnataka', stateCode: '29' };
    state.customer = {
      id: 'cust-1',
      name: 'Acme Pvt Ltd',
      gstin: '29AAAAA0000A1Z5',
      billingAddress: '100 MG Road, Bengaluru',
      shippingAddress: null,
      state: 'Karnataka',
      stateCode: '29',
    };
    state.createdInvoice = null;
    state.updatedInvoice = null;
    state.gstUpdates = [];
    state.jeUpdates = [];
  });

  test('createSalesInvoice uses configured company state (non-33) and calculates CGST+SGST for same state', async () => {
    const inv = await createSalesInvoice({
      companyId: 'comp-1',
      customerId: 'cust-1',
      invoiceDate: new Date('2026-12-17'),
      dueDate: new Date('2027-01-16'),
      items: [
        {
          itemId: 'item-1',
          itemCode: 'ITM-1',
          description: 'Conveyor Belt',
          quantity: 2,
          unit: 'pcs',
          rate: 5000,
          discount: 0,
          gstRate: 18,
        },
      ],
    });

    expect(inv.isInterState).toBe(false);
    expect(inv.cgstTotal).toBe(900);
    expect(inv.sgstTotal).toBe(900);
    expect(inv.igstTotal).toBe(0);
    expect(inv.grandTotal).toBe(11800);
  });

  test('updateSalesInvoice recalculates taxes, GST register & Journal lines when state or items change', async () => {
    await createSalesInvoice({
      companyId: 'comp-1',
      customerId: 'cust-1',
      invoiceDate: new Date('2026-12-17'),
      dueDate: new Date('2027-01-16'),
      items: [
        {
          itemId: 'item-1',
          itemCode: 'ITM-1',
          description: 'Conveyor Belt',
          quantity: 1,
          unit: 'pcs',
          rate: 10000,
          discount: 0,
          gstRate: 18,
        },
      ],
    });

    // Edit invoice: change customer billing state to Maharashtra (27) and apply ₹2,000 discount with 28% GST
    const updated = await updateSalesInvoice('inv-1', {
      customerState: 'Maharashtra',
      customerStateCode: '27',
      items: [
        {
          itemId: 'item-1',
          itemCode: 'ITM-1',
          description: 'Conveyor Belt',
          quantity: 1,
          unit: 'pcs',
          rate: 10000,
          discount: 2000,
          gstRate: 28,
        },
      ],
    });

    // Taxable = 8,000 @ 28% IGST = 2,240 => Grand Total = 10,240
    expect(updated.isInterState).toBe(true);
    expect(updated.placeOfSupply).toBe('Maharashtra');
    expect(updated.taxableAmount).toBe(8000);
    expect(updated.cgstTotal).toBe(0);
    expect(updated.sgstTotal).toBe(0);
    expect(updated.igstTotal).toBe(2240);
    expect(updated.grandTotal).toBe(10240);

    // Verify GST Register and Journal Entry were updated synchronously
    expect(state.gstUpdates[0].isInterState).toBe(true);
    expect(state.gstUpdates[0].igstAmount).toBe(2240);
    const jeLines = state.jeUpdates[0].lines.create;
    const totalDebit = jeLines.reduce((s: number, l: any) => s + l.debit, 0);
    const totalCredit = jeLines.reduce((s: number, l: any) => s + l.credit, 0);
    expect(totalDebit).toBe(10240);
    expect(totalCredit).toBe(10240);
  });

  test('createDeliveryChallan & updateDeliveryChallan compute Non-GST totals with zero tax', async () => {
    const dc = await createDeliveryChallan({
      companyId: 'comp-1',
      customerId: 'cust-1',
      challanDate: new Date('2027-01-01'),
      vehicleNumber: 'TN 37 AB 1234',
      items: [
        { itemId: 'item-1', itemCode: 'ITM-1', description: 'MS Roller', quantity: 4, unit: 'pcs', rate: 1250 },
        { itemId: 'item-1', itemCode: 'ITM-2', description: 'MS Bracket', quantity: 2, unit: 'pcs', rate: 500 },
      ],
    });

    expect(dc.totalAmount).toBe(6000);
    expect(dc.items[0].amount).toBe(5000);
    expect(dc.items[1].amount).toBe(1000);

    const updated = await updateDeliveryChallan('dc-1', {
      items: [{ itemId: 'item-1', itemCode: 'ITM-1', description: 'MS Roller', quantity: 5, unit: 'pcs', rate: 1000 }],
    });
    expect(updated.totalAmount).toBe(5000);
  });
});
