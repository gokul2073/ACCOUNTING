import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const schemaPath = path.join(process.cwd(), 'prisma', 'schema.prisma');
const candidateUrl =
  process.env.DATABASE_URL_POOLED ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  '';

const isPostgres =
  candidateUrl.startsWith('postgres://') ||
  candidateUrl.startsWith('postgresql://') ||
  candidateUrl.startsWith('prisma+postgres://');

const targetProvider = isPostgres ? 'postgresql' : 'sqlite';

if (fs.existsSync(schemaPath)) {
  const current = fs.readFileSync(schemaPath, 'utf8');
  const updated = current.replace(
    /provider\s*=\s*"(sqlite|postgresql)"/,
    `provider = "${targetProvider}"`
  );

  if (updated !== current) {
    fs.writeFileSync(schemaPath, updated, 'utf8');
    console.log(`[prepare-prisma] Switched Prisma datasource provider to "${targetProvider}".`);
  } else {
    console.log(`[prepare-prisma] Prisma datasource provider is "${targetProvider}".`);
  }
}

if (isPostgres && process.env.VERCEL === '1') {
  try {
    const pushEnv = {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL || process.env.POSTGRES_URL || candidateUrl,
    };
    console.log('[prepare-prisma] Syncing schema to Postgres with prisma db push...');
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit', env: pushEnv });
  } catch (err) {
    console.warn('[prepare-prisma] prisma db push skipped/warning:', err?.message || err);
  }
}
