import { NextResponse } from 'next/server';
import { getStorageMode } from '@/lib/db';

export async function GET() {
  return NextResponse.json(
    {
      success: true,
      mode: getStorageMode(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
