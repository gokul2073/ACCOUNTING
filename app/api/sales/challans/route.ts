import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createDeliveryChallan } from '@/modules/sales/pipeline';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get('companyId') || 'abc-engineering-company-id';

    const challans = await db.deliveryChallan.findMany({
      where: { companyId },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            address: true,
            city: true,
            state: true,
            stateCode: true,
            pinCode: true,
            phone: true,
            email: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            billingAddress: true,
            shippingAddress: true,
            state: true,
            stateCode: true,
            pinCode: true,
          },
        },
        items: {
          select: {
            id: true,
            itemId: true,
            itemCode: true,
            description: true,
            quantity: true,
            unit: true,
            rate: true,
            amount: true,
          },
        },
      },
      orderBy: { challanDate: 'desc' },
    });

    return NextResponse.json(
      { success: true, challans },
      { headers: { 'Cache-Control': 'public, max-age=3, stale-while-revalidate=15' } }
    );
  } catch (error: any) {
    console.error('Fetch Delivery Challans Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const challan = await createDeliveryChallan({
      companyId: body.companyId || 'abc-engineering-company-id',
      customerId: body.customerId,
      salesOrderId: body.salesOrderId || undefined,
      warehouseId: body.warehouseId || undefined,
      challanNumber: body.challanNumber || undefined,
      challanDate: new Date(body.challanDate || Date.now()),
      poNumber: body.poNumber || undefined,
      poDate: body.poDate ? new Date(body.poDate) : null,
      vehicleNumber: body.vehicleNumber || undefined,
      transporter: body.transporter || undefined,
      shippingAddress: body.shippingAddress !== undefined ? String(body.shippingAddress) : undefined,
      reason: body.reason || 'SUPPLY',
      remarks: body.remarks || undefined,
      items: body.items || [],
    });

    return NextResponse.json({ success: true, challan });
  } catch (error: any) {
    console.error('Delivery Challan Creation Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create delivery challan' },
      { status: 400 }
    );
  }
}
