import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { updateDeliveryChallan } from '@/modules/sales/pipeline';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const challan = await db.deliveryChallan.findUnique({
      where: { id },
      include: {
        company: true,
        customer: true,
        items: { include: { item: true } },
      },
    });

    if (!challan) {
      return NextResponse.json({ error: 'Delivery Challan not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, challan });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();

    const challan = await updateDeliveryChallan(id, {
      challanNumber: body.challanNumber,
      challanDate: body.challanDate ? new Date(body.challanDate) : undefined,
      customerId: body.customerId,
      poNumber: body.poNumber !== undefined ? body.poNumber : undefined,
      poDate: body.poDate !== undefined ? (body.poDate ? new Date(body.poDate) : null) : undefined,
      vehicleNumber: body.vehicleNumber !== undefined ? body.vehicleNumber : undefined,
      transporter: body.transporter !== undefined ? body.transporter : undefined,
      shippingAddress: body.shippingAddress !== undefined ? body.shippingAddress : undefined,
      reason: body.reason,
      status: body.status,
      remarks: body.remarks !== undefined ? body.remarks : undefined,
      items: body.items,
    });

    return NextResponse.json({ success: true, challan });
  } catch (error: any) {
    console.error('Update Delivery Challan Error:', error);
    const status = error.message === 'Delivery Challan not found' ? 404 : 500;
    return NextResponse.json(
      { error: error.message || 'Failed to update delivery challan' },
      { status }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const existing = await db.deliveryChallan.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Delivery Challan not found' }, { status: 404 });
    }

    await db.$transaction(async (tx) => {
      await tx.deliveryChallanItem.deleteMany({
        where: { deliveryChallanId: id },
      });
      await tx.deliveryChallan.delete({
        where: { id },
      });
    });

    return NextResponse.json({ success: true, message: 'Delivery Challan deleted successfully' });
  } catch (error: any) {
    console.error('Delete Delivery Challan Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete delivery challan' },
      { status: 500 }
    );
  }
}
