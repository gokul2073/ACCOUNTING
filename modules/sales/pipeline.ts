import { db } from '@/lib/db';
import { computeGstDocument, resolveStateInfo } from '@/modules/gst/engine';
import {
  postSalesInvoiceAccounting,
  postReceiptAccounting,
  validateBalancedJournal,
  type JournalLineInput,
} from '@/modules/accounting/engine';
import { recordStockMovement } from '@/modules/inventory/engine';
import { getNextDocumentNumber } from '@/modules/company/numbering';

export interface SalesInvoiceItemInput {
  itemId: string;
  itemCode: string;
  description: string;
  hsnCode?: string;
  quantity: number;
  unit: string;
  rate: number;
  discount?: number;
  gstRate: number;
}

export interface CreateSalesInvoiceInput {
  companyId: string;
  customerId: string;
  quotationId?: string;
  salesOrderId?: string;
  warehouseId?: string;
  invoiceNumber?: string;
  invoiceDate: Date;
  dueDate: Date;
  poNumber?: string;
  poDate?: Date;
  vehicleNo?: string;
  eWayBillNo?: string;
  netWeight?: string;
  shippingAddress?: string;
  customerState?: string;
  customerStateCode?: string;
  transportCharge?: number;
  transportGstRate?: number;
  notes?: string;
  items: SalesInvoiceItemInput[];
}

/**
 * Post Sales Invoice with atomic Inventory, GST & Accounting updates
 */
export async function createSalesInvoice(input: CreateSalesInvoiceInput) {
  const company = await db.company.findUnique({ where: { id: input.companyId } });
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!company || !customer) throw new Error('Company or Customer not found');

  const invoiceNumber = input.invoiceNumber?.trim()
    ? input.invoiceNumber.trim()
    : await getNextDocumentNumber(input.companyId, 'SALES_INVOICE');

  const companyState = resolveStateInfo(company.state, company.stateCode);
  const partyState = resolveStateInfo(
    input.customerState || customer.state,
    input.customerStateCode || (input.customerState ? undefined : customer.stateCode)
  );

  const summary = computeGstDocument({
    companyStateOrCode: companyState.stateCode || companyState.state,
    partyStateOrCode: partyState.stateCode || partyState.state,
    items: input.items,
    discountMode: 'TOTAL',
    transportCharge: input.transportCharge,
    transportGstRate: input.transportGstRate,
  });

  const {
    isInterState,
    subtotal: productSubtotal,
    discountTotal,
    transportCharge,
    transportGstRate,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    grandTotal,
  } = summary;

  const processedItems = summary.lines.map((line) => ({
    itemId: line.raw.itemId,
    itemCode: line.raw.itemCode,
    description: line.raw.description,
    hsnCode: line.raw.hsnCode,
    quantity: Number(line.raw.quantity) || 0,
    unit: line.raw.unit,
    rate: Number(line.raw.rate) || 0,
    discount: line.discount,
    taxableValue: line.taxableValue,
    gstRate: line.gstRate,
    cgstAmount: line.cgstAmount,
    sgstAmount: line.sgstAmount,
    igstAmount: line.igstAmount,
    totalAmount: line.totalAmount,
  }));

  // 1. Create Sales Invoice Record
  const invoice = await db.salesInvoice.create({
    data: {
      companyId: input.companyId,
      invoiceNumber,
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate,
      poNumber: input.poNumber,
      poDate: input.poDate,
      vehicleNo: input.vehicleNo,
      eWayBillNo: input.eWayBillNo,
      netWeight: input.netWeight,
      customerId: input.customerId,
      quotationId: input.quotationId,
      salesOrderId: input.salesOrderId,
      warehouseId: input.warehouseId,
      gstin: customer.gstin,
      billingAddress: customer.billingAddress,
      shippingAddress:
        input.shippingAddress !== undefined
          ? input.shippingAddress.trim() || null
          : customer.shippingAddress?.trim() || null,
      placeOfSupply: partyState.state || customer.state,
      isInterState,
      status: 'POSTED',
      paymentStatus: 'UNPAID',
      subtotal: Number(productSubtotal.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
      transportCharge,
      transportGstRate,
      taxableAmount,
      cgstTotal,
      sgstTotal,
      igstTotal,
      grandTotal,
      paidAmount: 0,
      balanceAmount: grandTotal,
      notes: input.notes,
      items: {
        create: processedItems,
      },
    },
    include: { items: true },
  });

  // 2. Record Inventory Movement for Goods items
  const warehouseId = input.warehouseId || 'wh-main-godown';
  for (const item of input.items) {
    const itemData = await db.item.findUnique({ where: { id: item.itemId } });
    if (itemData && itemData.itemType === 'GOODS') {
      await recordStockMovement({
        companyId: input.companyId,
        itemId: item.itemId,
        warehouseId,
        transactionDate: input.invoiceDate,
        transactionType: 'SALES',
        referenceType: 'SalesInvoice',
        referenceId: invoice.id,
        quantityIn: 0,
        quantityOut: item.quantity,
        rate: item.rate,
      });
    }
  }

  // 3. Post Accounting Journal Entry
  await postSalesInvoiceAccounting({
    companyId: input.companyId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: input.invoiceDate,
    customerId: customer.id,
    customerName: customer.name,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    grandTotal,
    isInterState,
  });

  // 4. Log GST Transaction Record
  await db.gstTransaction.create({
    data: {
      companyId: input.companyId,
      docType: 'SALES_INVOICE',
      docId: invoice.id,
      docNumber: invoice.invoiceNumber,
      docDate: input.invoiceDate,
      customerId: customer.id,
      gstin: customer.gstin,
      placeOfSupply: partyState.state || customer.state,
      isInterState,
      taxableAmount,
      cgstAmount: cgstTotal,
      sgstAmount: sgstTotal,
      igstAmount: igstTotal,
      totalTax: cgstTotal + sgstTotal + igstTotal,
      grandTotal,
    },
  });

  return invoice;
}

/**
 * Record Customer Receipt and allocate to invoices
 */
export async function createReceipt(input: {
  companyId: string;
  customerId: string;
  receiptDate: Date;
  paymentMode: string;
  bankAccountId?: string;
  amount: number;
  referenceNo?: string;
  notes?: string;
  allocations: { salesInvoiceId: string; amount: number }[];
}) {
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!customer) throw new Error('Customer not found');

  const receiptNumber = await getNextDocumentNumber(input.companyId, 'RECEIPT');

  // 1. Create Receipt Record
  const receipt = await db.receipt.create({
    data: {
      companyId: input.companyId,
      receiptNumber,
      receiptDate: input.receiptDate,
      customerId: input.customerId,
      paymentMode: input.paymentMode,
      bankAccountId: input.bankAccountId,
      amount: input.amount,
      referenceNo: input.referenceNo,
      notes: input.notes,
      status: 'POSTED',
      allocations: {
        create: input.allocations,
      },
    },
  });

  // 2. Update Invoice Paid / Balance amounts & Payment Status
  for (const alloc of input.allocations) {
    const inv = await db.salesInvoice.findUnique({ where: { id: alloc.salesInvoiceId } });
    if (inv) {
      const newPaid = Number((inv.paidAmount + alloc.amount).toFixed(2));
      const newBalance = Number(Math.max(0, inv.grandTotal - newPaid).toFixed(2));
      const newStatus = newBalance <= 0 ? 'PAID' : 'PARTIAL';

      await db.salesInvoice.update({
        where: { id: inv.id },
        data: { paidAmount: newPaid, balanceAmount: newBalance, paymentStatus: newStatus },
      });
    }
  }

  // 3. Post Receipt Accounting Entry
  await postReceiptAccounting({
    companyId: input.companyId,
    receiptId: receipt.id,
    receiptNumber: receipt.receiptNumber,
    receiptDate: input.receiptDate,
    customerId: customer.id,
    customerName: customer.name,
    amount: input.amount,
    bankAccountId: input.bankAccountId,
    paymentMode: input.paymentMode,
  });

  return receipt;
}

export interface CreateQuotationInput {
  companyId: string;
  customerId: string;
  quotationDate: Date;
  validUntil: Date;
  deliveryDays?: number;
  customerState?: string;
  customerStateCode?: string;
  salesperson?: string;
  reference?: string;
  terms?: string;
  notes?: string;
  items: SalesInvoiceItemInput[];
}

/**
 * Create a new Quotation with GST calculations
 */
export async function createQuotation(input: CreateQuotationInput) {
  const company = await db.company.findUnique({ where: { id: input.companyId } });
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!company || !customer) throw new Error('Company or Customer not found');

  const quotationNumber = await getNextDocumentNumber(input.companyId, 'QUOTATION');
  const companyState = resolveStateInfo(company.state, company.stateCode);
  const partyState = resolveStateInfo(
    input.customerState || customer.state,
    input.customerStateCode || (input.customerState ? undefined : customer.stateCode)
  );

  const summary = computeGstDocument({
    companyStateOrCode: companyState.stateCode || companyState.state,
    partyStateOrCode: partyState.stateCode || partyState.state,
    items: input.items,
    discountMode: 'TOTAL',
  });

  const processedItems = summary.lines.map((line) => ({
    itemId: line.raw.itemId,
    itemCode: line.raw.itemCode,
    description: line.raw.description,
    hsnCode: line.raw.hsnCode,
    quantity: Number(line.raw.quantity) || 0,
    unit: line.raw.unit,
    rate: Number(line.raw.rate) || 0,
    discount: line.discount,
    taxableValue: line.taxableValue,
    gstRate: line.gstRate,
    cgstAmount: line.cgstAmount,
    sgstAmount: line.sgstAmount,
    igstAmount: line.igstAmount,
    totalAmount: line.totalAmount,
  }));

  const quotation = await db.quotation.create({
    data: {
      companyId: input.companyId,
      quotationNumber,
      quotationDate: input.quotationDate,
      validUntil: input.validUntil,
      deliveryDays: input.deliveryDays && input.deliveryDays > 0 ? Math.round(input.deliveryDays) : 2,
      customerId: input.customerId,
      salesperson: input.salesperson,
      reference: input.reference,
      status: 'SENT',
      subtotal: summary.subtotal,
      discountTotal: summary.discountTotal,
      taxableAmount: summary.taxableAmount,
      cgstTotal: summary.cgstTotal,
      sgstTotal: summary.sgstTotal,
      igstTotal: summary.igstTotal,
      grandTotal: summary.grandTotal,
      terms: input.terms,
      notes: input.notes,
      items: {
        create: processedItems,
      },
    },
    include: { items: true, customer: true, company: true },
  });

  return quotation;
}

export interface CreateSalesOrderInput {
  companyId: string;
  customerId: string;
  quotationId?: string;
  orderDate: Date;
  deliveryDate?: Date;
  customerState?: string;
  customerStateCode?: string;
  poNumber?: string;
  poDate?: Date;
  vehicleNo?: string;
  terms?: string;
  notes?: string;
  items: SalesInvoiceItemInput[];
}

/**
 * Create a new Sales Order with GST calculations
 */
export async function createSalesOrder(input: CreateSalesOrderInput) {
  const company = await db.company.findUnique({ where: { id: input.companyId } });
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!company || !customer) throw new Error('Company or Customer not found');

  const orderNumber = await getNextDocumentNumber(input.companyId, 'SALES_ORDER');
  const companyState = resolveStateInfo(company.state, company.stateCode);
  const partyState = resolveStateInfo(
    input.customerState || customer.state,
    input.customerStateCode || (input.customerState ? undefined : customer.stateCode)
  );

  const summary = computeGstDocument({
    companyStateOrCode: companyState.stateCode || companyState.state,
    partyStateOrCode: partyState.stateCode || partyState.state,
    items: input.items,
    discountMode: 'TOTAL',
  });

  const processedItems = summary.lines.map((line) => ({
    itemId: line.raw.itemId,
    itemCode: line.raw.itemCode,
    description: line.raw.description,
    quantity: Number(line.raw.quantity) || 0,
    unit: line.raw.unit,
    rate: Number(line.raw.rate) || 0,
    discount: line.discount,
    taxableValue: line.taxableValue,
    gstRate: line.gstRate,
    cgstAmount: line.cgstAmount,
    sgstAmount: line.sgstAmount,
    igstAmount: line.igstAmount,
    totalAmount: line.totalAmount,
  }));

  const salesOrder = await db.salesOrder.create({
    data: {
      companyId: input.companyId,
      orderNumber,
      orderDate: input.orderDate,
      deliveryDate: input.deliveryDate,
      poNumber: input.poNumber,
      poDate: input.poDate,
      vehicleNo: input.vehicleNo,
      customerId: input.customerId,
      quotationId: input.quotationId,
      status: 'CONFIRMED',
      subtotal: summary.subtotal,
      taxableAmount: summary.taxableAmount,
      cgstTotal: summary.cgstTotal,
      sgstTotal: summary.sgstTotal,
      igstTotal: summary.igstTotal,
      grandTotal: summary.grandTotal,
      terms: input.terms,
      notes: input.notes,
      items: {
        create: processedItems,
      },
    },
    include: { items: true, customer: true, company: true },
  });

  if (input.quotationId) {
    await db.quotation.update({
      where: { id: input.quotationId },
      data: { status: 'CONVERTED' },
    });
  }

  return salesOrder;
}

/**
 * Convert Quotation to Sales Order
 */
export async function convertQuotationToSalesOrder(quotationId: string, companyId: string) {
  const quotation = await db.quotation.findUnique({
    where: { id: quotationId },
    include: { items: true },
  });
  if (!quotation) throw new Error('Quotation not found');

  const deliveryDays = quotation.deliveryDays && quotation.deliveryDays > 0 ? quotation.deliveryDays : 2;

  const salesOrder = await createSalesOrder({
    companyId,
    customerId: quotation.customerId,
    quotationId: quotation.id,
    orderDate: new Date(),
    deliveryDate: new Date(Date.now() + deliveryDays * 86400000),
    terms: quotation.terms || undefined,
    notes: quotation.notes || undefined,
    items: quotation.items.map((i) => ({
      itemId: i.itemId,
      itemCode: i.itemCode,
      description: i.description,
      hsnCode: i.hsnCode || undefined,
      quantity: i.quantity,
      unit: i.unit,
      rate: i.rate,
      discount: i.discount,
      gstRate: i.gstRate,
    })),
  });

  return salesOrder;
}

async function getOrCreateTransportItem(companyId: string, defaultGstRate: number) {
  let item = await db.item.findFirst({
    where: {
      companyId,
      OR: [
        { itemCode: 'SRV-TRANSPORT' },
        { name: { contains: 'Transport' } },
        { name: { contains: 'Freight' } },
      ],
    },
    include: { hsnCode: true },
  });

  if (item) return item;

  let unit = (await db.unit.findFirst({ where: { symbol: 'pcs' } })) || (await db.unit.findFirst());
  if (!unit) {
    unit = await db.unit.create({
      data: { name: 'Piece', symbol: 'pcs' },
    });
  }

  let gstRateRec = (await db.gstRate.findFirst({ where: { rate: defaultGstRate } })) || (await db.gstRate.findFirst());
  if (!gstRateRec) {
    gstRateRec = await db.gstRate.create({
      data: {
        name: `${defaultGstRate}%`,
        rate: defaultGstRate,
        cgstRate: defaultGstRate / 2,
        sgstRate: defaultGstRate / 2,
        igstRate: defaultGstRate,
      },
    });
  }

  let hsn = await db.hsnCode.findFirst({ where: { code: '9965' } });
  if (!hsn) {
    hsn = await db.hsnCode.create({
      data: { code: '9965', description: 'Goods transport services', type: 'SERVICES' },
    });
  }

  item = await db.item.create({
    data: {
      companyId,
      itemCode: 'SRV-TRANSPORT',
      name: 'Freight & Transportation Charges',
      description: 'Transportation & Freight Charges',
      itemType: 'SERVICES',
      unitId: unit.id,
      gstRateId: gstRateRec.id,
      hsnCodeId: hsn.id,
      salesPrice: 0,
    },
    include: { hsnCode: true },
  });

  return item;
}

/**
 * Convert Sales Order to Sales Invoice
 */
export async function convertSalesOrderToInvoice(
  salesOrderId: string,
  companyId?: string,
  extraDetails?: {
    invoiceNumber?: string;
    poNumber?: string;
    poDate?: Date;
    vehicleNo?: string;
    eWayBillNo?: string;
    netWeight?: string;
    shippingAddress?: string;
    transportCharge?: number;
    transportGstRate?: number;
  }
) {
  const salesOrder = await db.salesOrder.findUnique({
    where: { id: salesOrderId },
    include: {
      items: {
        include: { item: { include: { hsnCode: true } } },
      },
    },
  });
  if (!salesOrder) throw new Error('Sales Order not found');

  const targetCompanyId = companyId || salesOrder.companyId;

  const invoiceItems: SalesInvoiceItemInput[] = salesOrder.items
    .filter((i) => i.itemCode !== 'SRV-TRANSPORT' && !i.description?.toLowerCase().includes('freight & transport'))
    .map((i) => ({
      itemId: i.itemId,
      itemCode: i.itemCode,
      description: i.description,
      hsnCode: i.item?.hsnCode?.code || undefined,
      quantity: i.quantity,
      unit: i.unit,
      rate: i.rate,
      discount: i.discount,
      gstRate: i.gstRate,
    }));

  const invoice = await createSalesInvoice({
    companyId: targetCompanyId,
    customerId: salesOrder.customerId,
    salesOrderId: salesOrder.id,
    invoiceNumber: extraDetails?.invoiceNumber || undefined,
    invoiceDate: new Date(),
    dueDate: new Date(Date.now() + 30 * 86400000),
    poNumber: extraDetails?.poNumber || salesOrder.poNumber || undefined,
    poDate: extraDetails?.poDate || salesOrder.poDate || undefined,
    vehicleNo: extraDetails?.vehicleNo || salesOrder.vehicleNo || undefined,
    eWayBillNo: extraDetails?.eWayBillNo || undefined,
    netWeight: extraDetails?.netWeight || undefined,
    shippingAddress: extraDetails?.shippingAddress,
    transportCharge: extraDetails?.transportCharge !== undefined ? extraDetails.transportCharge : salesOrder.transportCharge || 0,
    transportGstRate: extraDetails?.transportGstRate !== undefined ? extraDetails.transportGstRate : salesOrder.transportGstRate || 18,
    notes: salesOrder.notes || undefined,
    items: invoiceItems,
  });

  await db.salesOrder.update({
    where: { id: salesOrderId },
    data: { status: 'INVOICED' },
  });

  return invoice;
}

export interface UpdateSalesInvoiceInput {
  invoiceNumber?: string;
  invoiceDate?: Date;
  dueDate?: Date;
  customerId?: string;
  customerState?: string;
  customerStateCode?: string;
  vehicleNo?: string;
  poNumber?: string;
  poDate?: Date | null;
  eWayBillNo?: string;
  netWeight?: string;
  shippingAddress?: string | null;
  transportCharge?: number;
  transportGstRate?: number;
  notes?: string;
  items?: SalesInvoiceItemInput[];
}

/**
 * Update an existing Sales Invoice and atomically recalculate GST, totals,
 * GST register, and Double-Entry Accounting journal lines.
 */
export async function updateSalesInvoice(invoiceId: string, input: UpdateSalesInvoiceInput) {
  const existing = await db.salesInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      company: true,
      customer: true,
      items: true,
    },
  });

  if (!existing) {
    throw new Error('Invoice not found');
  }

  const targetCustomer =
    input.customerId && input.customerId !== existing.customerId
      ? await db.customer.findUnique({ where: { id: input.customerId } })
      : existing.customer;

  if (!targetCustomer) {
    throw new Error('Customer not found');
  }

  const companyState = resolveStateInfo(existing.company.state, existing.company.stateCode);

  // Determine effective billing state for the invoice
  const fallbackStateName =
    input.customerId && input.customerId !== existing.customerId
      ? targetCustomer.state
      : existing.placeOfSupply || targetCustomer.state;
  const fallbackStateCode =
    input.customerId && input.customerId !== existing.customerId
      ? targetCustomer.stateCode
      : existing.placeOfSupply && existing.placeOfSupply !== targetCustomer.state
        ? undefined
        : targetCustomer.stateCode;

  const partyState = resolveStateInfo(
    input.customerState !== undefined ? input.customerState : fallbackStateName,
    input.customerStateCode !== undefined
      ? input.customerStateCode
      : input.customerState !== undefined
        ? undefined
        : fallbackStateCode
  );

  const sourceItems: SalesInvoiceItemInput[] = input.items
    ? input.items
    : existing.items.map((item) => ({
      itemId: item.itemId,
      itemCode: item.itemCode,
      description: item.description,
      hsnCode: item.hsnCode || undefined,
      quantity: item.quantity,
      unit: item.unit,
      rate: item.rate,
      discount: item.discount,
      gstRate: item.gstRate,
    }));

  const effectiveTransportCharge =
    input.transportCharge !== undefined ? Number(input.transportCharge) || 0 : existing.transportCharge;
  const effectiveTransportGstRate =
    input.transportGstRate !== undefined ? Number(input.transportGstRate) : existing.transportGstRate;

  const summary = computeGstDocument({
    companyStateOrCode: companyState.stateCode || companyState.state,
    partyStateOrCode: partyState.stateCode || partyState.state,
    items: sourceItems,
    discountMode: 'TOTAL',
    transportCharge: effectiveTransportCharge,
    transportGstRate: effectiveTransportGstRate,
  });

  const newInvoiceNumber = input.invoiceNumber?.trim() || existing.invoiceNumber;
  const newInvoiceDate = input.invoiceDate || existing.invoiceDate;
  const newBalanceAmount = Number(Math.max(0, summary.grandTotal - existing.paidAmount).toFixed(2));
  const newPaymentStatus =
    newBalanceAmount <= 0 ? 'PAID' : existing.paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

  return await db.$transaction(async (tx) => {
    if (input.items) {
      await tx.salesInvoiceItem.deleteMany({ where: { salesInvoiceId: invoiceId } });
      await tx.salesInvoiceItem.createMany({
        data: summary.lines.map((line) => ({
          salesInvoiceId: invoiceId,
          itemId: line.raw.itemId,
          itemCode: line.raw.itemCode,
          description: line.raw.description,
          hsnCode: line.raw.hsnCode,
          quantity: Number(line.raw.quantity) || 0,
          unit: line.raw.unit,
          rate: Number(line.raw.rate) || 0,
          discount: line.discount,
          taxableValue: line.taxableValue,
          gstRate: line.gstRate,
          cgstAmount: line.cgstAmount,
          sgstAmount: line.sgstAmount,
          igstAmount: line.igstAmount,
          totalAmount: line.totalAmount,
        })),
      });
    } else {
      for (let i = 0; i < existing.items.length; i++) {
        const line = summary.lines[i];
        await tx.salesInvoiceItem.update({
          where: { id: existing.items[i].id },
          data: {
            taxableValue: line.taxableValue,
            cgstAmount: line.cgstAmount,
            sgstAmount: line.sgstAmount,
            igstAmount: line.igstAmount,
            totalAmount: line.totalAmount,
          },
        });
      }
    }

    const updatedInvoice = await tx.salesInvoice.update({
      where: { id: invoiceId },
      data: {
        invoiceNumber: newInvoiceNumber,
        invoiceDate: newInvoiceDate,
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.customerId !== undefined
          ? {
            customerId: targetCustomer.id,
            gstin: targetCustomer.gstin,
            billingAddress: targetCustomer.billingAddress,
          }
          : {}),
        ...(input.vehicleNo !== undefined ? { vehicleNo: input.vehicleNo } : {}),
        ...(input.poNumber !== undefined ? { poNumber: input.poNumber } : {}),
        ...(input.poDate !== undefined ? { poDate: input.poDate } : {}),
        ...(input.eWayBillNo !== undefined ? { eWayBillNo: input.eWayBillNo } : {}),
        ...(input.netWeight !== undefined ? { netWeight: input.netWeight } : {}),
        ...(input.shippingAddress !== undefined
          ? { shippingAddress: input.shippingAddress ? String(input.shippingAddress).trim() : null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        placeOfSupply: partyState.state || targetCustomer.state,
        isInterState: summary.isInterState,
        subtotal: summary.subtotal,
        discountTotal: summary.discountTotal,
        transportCharge: summary.transportCharge,
        transportGstRate: summary.transportGstRate,
        taxableAmount: summary.taxableAmount,
        cgstTotal: summary.cgstTotal,
        sgstTotal: summary.sgstTotal,
        igstTotal: summary.igstTotal,
        grandTotal: summary.grandTotal,
        balanceAmount: newBalanceAmount,
        paymentStatus: newPaymentStatus,
      },
      include: {
        customer: true,
        items: { include: { item: true } },
        company: true,
      },
    });

    // Update GST transaction register
    await tx.gstTransaction.updateMany({
      where: { docType: 'SALES_INVOICE', docId: invoiceId },
      data: {
        docNumber: newInvoiceNumber,
        docDate: newInvoiceDate,
        customerId: targetCustomer.id,
        gstin: targetCustomer.gstin,
        placeOfSupply: partyState.state || targetCustomer.state,
        isInterState: summary.isInterState,
        taxableAmount: summary.taxableAmount,
        cgstAmount: summary.cgstTotal,
        sgstAmount: summary.sgstTotal,
        igstAmount: summary.igstTotal,
        totalTax: summary.totalTax,
        grandTotal: summary.grandTotal,
      },
    });

    // Update linked Double-Entry Journal lines so accounting remains balanced
    const journalEntry = await tx.journalEntry.findFirst({
      where: { referenceType: 'SalesInvoice', referenceId: invoiceId },
    });

    if (journalEntry) {
      const jeLines: JournalLineInput[] = [
        {
          accountId: 'acc-ar',
          debit: summary.grandTotal,
          credit: 0,
          lineNarration: `Sales Invoice ${newInvoiceNumber} - ${targetCustomer.name}`,
          partnerType: 'CUSTOMER',
          partnerId: targetCustomer.id,
        },
        {
          accountId: 'acc-sales',
          debit: 0,
          credit: summary.taxableAmount,
          lineNarration: `Sales Taxable Value for Invoice ${newInvoiceNumber}`,
        },
      ];

      if (!summary.isInterState) {
        if (summary.cgstTotal > 0) {
          jeLines.push({
            accountId: 'acc-output-cgst',
            debit: 0,
            credit: summary.cgstTotal,
            lineNarration: `Output CGST for Invoice ${newInvoiceNumber}`,
          });
        }
        if (summary.sgstTotal > 0) {
          jeLines.push({
            accountId: 'acc-output-sgst',
            debit: 0,
            credit: summary.sgstTotal,
            lineNarration: `Output SGST for Invoice ${newInvoiceNumber}`,
          });
        }
      } else if (summary.igstTotal > 0) {
        jeLines.push({
          accountId: 'acc-output-igst',
          debit: 0,
          credit: summary.igstTotal,
          lineNarration: `Output IGST for Invoice ${newInvoiceNumber}`,
        });
      }

      const validation = validateBalancedJournal(jeLines);
      if (!validation.isValid) {
        throw new Error(`Unbalanced Journal Entry on invoice update: Diff ${validation.diff}`);
      }

      await tx.journalEntryLine.deleteMany({ where: { journalEntryId: journalEntry.id } });
      await tx.journalEntry.update({
        where: { id: journalEntry.id },
        data: {
          voucherNumber: `JV-${newInvoiceNumber}`,
          voucherDate: newInvoiceDate,
          referenceNumber: newInvoiceNumber,
          narration: `Being sales invoice ${newInvoiceNumber} raised to ${targetCustomer.name}`,
          lines: { create: jeLines },
        },
      });
    }

    return updatedInvoice;
  });
}

export interface DeliveryChallanItemInput {
  itemId: string;
  itemCode: string;
  description: string;
  quantity: number;
  unit: string;
  rate?: number;
}

export interface CreateDeliveryChallanInput {
  companyId: string;
  customerId: string;
  salesOrderId?: string;
  warehouseId?: string;
  challanNumber?: string;
  challanDate: Date;
  poNumber?: string;
  poDate?: Date | null;
  vehicleNumber?: string;
  transporter?: string;
  shippingAddress?: string | null;
  reason?: string;
  remarks?: string;
  items: DeliveryChallanItemInput[];
}

export interface UpdateDeliveryChallanInput {
  challanNumber?: string;
  challanDate?: Date;
  customerId?: string;
  poNumber?: string | null;
  poDate?: Date | null;
  vehicleNumber?: string | null;
  transporter?: string | null;
  shippingAddress?: string | null;
  reason?: string;
  status?: string;
  remarks?: string | null;
  items?: DeliveryChallanItemInput[];
}

function buildDeliveryChallanLines(items: DeliveryChallanItemInput[]) {
  let totalAmount = 0;
  const processedItems = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const amount = Number((qty * rate).toFixed(2));
    totalAmount += amount;

    return {
      itemId: item.itemId,
      itemCode: item.itemCode,
      description: item.description,
      quantity: qty,
      unit: item.unit || 'pcs',
      rate,
      amount,
    };
  });

  return {
    processedItems,
    totalAmount: Number(totalAmount.toFixed(2)),
  };
}

/**
 * Create a Non-GST Delivery Challan (Zero GST / Tax)
 */
export async function createDeliveryChallan(input: CreateDeliveryChallanInput) {
  const company = await db.company.findUnique({ where: { id: input.companyId } });
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!company || !customer) throw new Error('Company or Customer not found');

  const challanNumber = input.challanNumber?.trim()
    ? input.challanNumber.trim()
    : await getNextDocumentNumber(input.companyId, 'DELIVERY_CHALLAN');

  const { processedItems, totalAmount } = buildDeliveryChallanLines(input.items);

  const resolvedShippingAddress =
    input.shippingAddress !== undefined
      ? input.shippingAddress?.trim() || null
      : customer.shippingAddress?.trim() || null;

  const challan = await db.deliveryChallan.create({
    data: {
      companyId: input.companyId,
      challanNumber,
      challanDate: input.challanDate,
      customerId: input.customerId,
      salesOrderId: input.salesOrderId || null,
      warehouseId: input.warehouseId || null,
      poNumber: input.poNumber?.trim() || null,
      poDate: input.poDate || null,
      vehicleNumber: input.vehicleNumber?.trim() || null,
      transporter: input.transporter?.trim() || null,
      shippingAddress: resolvedShippingAddress,
      reason: input.reason || 'SUPPLY',
      status: 'DELIVERED',
      totalAmount,
      remarks: input.remarks?.trim() || null,
      items: {
        create: processedItems,
      },
    },
    include: {
      company: true,
      customer: true,
      items: { include: { item: true } },
    },
  });

  return challan;
}

/**
 * Update an existing Non-GST Delivery Challan
 */
export async function updateDeliveryChallan(challanId: string, input: UpdateDeliveryChallanInput) {
  const existing = await db.deliveryChallan.findUnique({
    where: { id: challanId },
    include: { items: true },
  });
  if (!existing) throw new Error('Delivery Challan not found');

  const sourceItems: DeliveryChallanItemInput[] = input.items
    ? input.items
    : existing.items.map((it) => ({
        itemId: it.itemId,
        itemCode: it.itemCode,
        description: it.description,
        quantity: it.quantity,
        unit: it.unit,
        rate: it.rate,
      }));

  const { processedItems, totalAmount } = buildDeliveryChallanLines(sourceItems);

  return await db.$transaction(async (tx) => {
    if (input.items) {
      await tx.deliveryChallanItem.deleteMany({ where: { deliveryChallanId: challanId } });
      await tx.deliveryChallanItem.createMany({
        data: processedItems.map((line) => ({
          deliveryChallanId: challanId,
          ...line,
        })),
      });
    }

    return await tx.deliveryChallan.update({
      where: { id: challanId },
      data: {
        ...(input.challanNumber?.trim() ? { challanNumber: input.challanNumber.trim() } : {}),
        ...(input.challanDate !== undefined ? { challanDate: input.challanDate } : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
        ...(input.poNumber !== undefined ? { poNumber: input.poNumber ? input.poNumber.trim() : null } : {}),
        ...(input.poDate !== undefined ? { poDate: input.poDate } : {}),
        ...(input.vehicleNumber !== undefined ? { vehicleNumber: input.vehicleNumber ? input.vehicleNumber.trim() : null } : {}),
        ...(input.transporter !== undefined ? { transporter: input.transporter ? input.transporter.trim() : null } : {}),
        ...(input.shippingAddress !== undefined
          ? { shippingAddress: input.shippingAddress ? input.shippingAddress.trim() : null }
          : {}),
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks ? input.remarks.trim() : null } : {}),
        totalAmount,
      },
      include: {
        company: true,
        customer: true,
        items: { include: { item: true } },
      },
    });
  });
}




