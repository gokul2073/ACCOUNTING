import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const directUrl =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.DATABASE_URL_POOLED ||
  '';

const isPostgres =
  directUrl.startsWith('postgres://') ||
  directUrl.startsWith('postgresql://') ||
  directUrl.startsWith('prisma+postgres://');

if (!isPostgres) {
  console.log('[ensure-postgres-db] Skipping (non-Postgres datasource).');
  process.exit(0);
}

const MODELS = [
  'company',
  'financialYear',
  'user',
  'auditLog',
  'documentSequence',
  'customer',
  'supplier',
  'warehouse',
  'category',
  'brand',
  'unit',
  'hsnCode',
  'gstRate',
  'item',
  'accountGroup',
  'account',
  'journalEntry',
  'journalEntryLine',
  'quotation',
  'quotationItem',
  'salesOrder',
  'salesOrderItem',
  'deliveryChallan',
  'deliveryChallanItem',
  'salesInvoice',
  'salesInvoiceItem',
  'creditNote',
  'creditNoteItem',
  'receipt',
  'receiptAllocation',
  'purchaseOrder',
  'purchaseOrderItem',
  'goodsReceipt',
  'goodsReceiptItem',
  'purchaseInvoice',
  'purchaseInvoiceItem',
  'debitNote',
  'debitNoteItem',
  'payment',
  'paymentAllocation',
  'stockTransaction',
  'stockBalance',
  'expense',
  'bankAccount',
  'bankTransaction',
  'gstTransaction',
];

function sortHierarchyRows(rows) {
  const remaining = [...rows];
  const insertedIds = new Set();
  const ordered = [];

  while (remaining.length > 0) {
    let progressed = false;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      const row = remaining[i];
      if (!row.parentId || insertedIds.has(row.parentId)) {
        ordered.push(row);
        insertedIds.add(row.id);
        remaining.splice(i, 1);
        progressed = true;
      }
    }
    if (!progressed) {
      ordered.push(...remaining);
      break;
    }
  }
  return ordered;
}

async function main() {
  const env = { ...process.env, DATABASE_URL: directUrl };
  console.log('[ensure-postgres-db] Pushing schema to Postgres...');
  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env });

  const prisma = new PrismaClient({
    datasources: { db: { url: directUrl } },
  });

  try {
    const existingCompanies = await prisma.company.count();
    if (existingCompanies > 0) {
      // Backfill default username ('admin') only if not already set on the admin account
      await prisma.user.updateMany({
        where: { id: 'user-admin-id', username: null },
        data: { username: 'admin' },
      });
      console.log(`[ensure-postgres-db] Postgres already initialized (${existingCompanies} company found).`);
      return;
    }

    const snapshotPath = path.join(process.cwd(), 'prisma', 'snapshot.json');
    if (!fs.existsSync(snapshotPath)) {
      console.log('[ensure-postgres-db] No snapshot.json found; running prisma/seed.ts...');
      execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env });
      return;
    }

    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    let insertedTotal = 0;

    for (const model of MODELS) {
      let rows = snapshot[model] || [];
      if (!rows.length) continue;

      if (model === 'accountGroup' || model === 'account') {
        rows = sortHierarchyRows(rows);
      }

      const delegate = prisma[model];
      if (!delegate?.createMany) continue;

      // Insert in chunks of 100 to avoid oversized Postgres parameter batches
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100);
        await delegate.createMany({
          data: chunk,
          skipDuplicates: true,
        });
      }
      insertedTotal += rows.length;
    }

    console.log(`[ensure-postgres-db] Seeded ${insertedTotal} initial records from snapshot.json into Postgres.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[ensure-postgres-db] Failed:', err);
  process.exit(1);
});
