import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { updateSalesInvoice } from '@/modules/sales/pipeline';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const invoice = await db.salesInvoice.findUnique({
      where: { id },
      include: {
        customer: true,
        items: { include: { item: true } },
        company: true,
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: 'Sales Invoice not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, invoice });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const existing = await db.salesInvoice.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    // Atomic multi-table cleanup inside a transaction to prevent FK constraint failures
    await db.$transaction(async (tx) => {
      // 1. Delete associated receipt allocations
      await tx.receiptAllocation.deleteMany({
        where: { salesInvoiceId: id },
      });

      // 2. Unlink or delete associated credit notes
      await tx.creditNote.updateMany({
        where: { salesInvoiceId: id },
        data: { salesInvoiceId: null },
      });

      // 3. Delete stock transactions recorded for this invoice
      await tx.stockTransaction.deleteMany({
        where: { referenceType: 'SalesInvoice', referenceId: id },
      });

      // 4. Delete journal entries & lines posted for this invoice
      const journalEntries = await tx.journalEntry.findMany({
        where: { referenceType: 'SalesInvoice', referenceId: id },
        select: { id: true },
      });
      const jeIds = journalEntries.map((je) => je.id);
      if (jeIds.length > 0) {
        await tx.journalEntryLine.deleteMany({
          where: { journalEntryId: { in: jeIds } },
        });
        await tx.journalEntry.deleteMany({
          where: { id: { in: jeIds } },
        });
      }

      // 5. Delete GST audit transaction entries
      await tx.gstTransaction.deleteMany({
        where: { docType: 'SALES_INVOICE', docId: id },
      });

      // 6. Delete invoice line items
      await tx.salesInvoiceItem.deleteMany({
        where: { salesInvoiceId: id },
      });

      // 7. Reset linked Sales Order status to CONFIRMED if present
      if (existing.salesOrderId) {
        await tx.salesOrder.update({
          where: { id: existing.salesOrderId },
          data: { status: 'CONFIRMED' },
        });
      }

      // 8. Delete the Sales Invoice record
      await tx.salesInvoice.delete({
        where: { id },
      });
    });

    return NextResponse.json({ success: true, message: 'Invoice deleted successfully' });
  } catch (error: any) {
    console.error('Delete Invoice Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete invoice' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const {
      invoiceNumber,
      invoiceDate,
      dueDate,
      customerId,
      customerState,
      customerStateCode,
      vehicleNo,
      poNumber,
      poDate,
      eWayBillNo,
      netWeight,
      shippingAddress,
      transportCharge,
      transportGstRate,
      notes,
      items,
    } = body;

    const updated = await updateSalesInvoice(id, {
      invoiceNumber,
      invoiceDate: invoiceDate ? new Date(invoiceDate) : undefined,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      customerId,
      customerState,
      customerStateCode,
      vehicleNo,
      poNumber,
      poDate: poDate !== undefined ? (poDate ? new Date(poDate) : null) : undefined,
      eWayBillNo,
      netWeight,
      shippingAddress: shippingAddress !== undefined ? (shippingAddress ? String(shippingAddress).trim() : null) : undefined,
      transportCharge: transportCharge !== undefined ? parseFloat(transportCharge) || 0 : undefined,
      transportGstRate: transportGstRate !== undefined ? parseFloat(transportGstRate) : undefined,
      notes,
      items,
    });

    return NextResponse.json({ success: true, invoice: updated });
  } catch (error: any) {
    console.error('Update Invoice Error:', error);
    const status = error.message === 'Invoice not found' ? 404 : 500;
    return NextResponse.json({ error: error.message || 'Failed to update invoice' }, { status });
  }
}


