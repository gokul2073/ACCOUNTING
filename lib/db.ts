import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PrismaClient } from '@prisma/client';

export type StorageMode = 'postgres' | 'ephemeral-sqlite' | 'local-sqlite';

function resolveDatabaseConfig(): { url: string; mode: StorageMode } {
  const remoteUrl =
    process.env.DATABASE_URL_POOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    '';

  const isPostgres =
    remoteUrl.startsWith('postgres://') ||
    remoteUrl.startsWith('postgresql://') ||
    remoteUrl.startsWith('prisma+postgres://');

  if (isPostgres) {
    if (!process.env.DATABASE_URL) {
      process.env.DATABASE_URL = remoteUrl;
    }
    return { url: remoteUrl, mode: 'postgres' };
  }

  // On Vercel serverless, /var/task is read-only and envs may omit DATABASE_URL.
  // Copy bundled prisma/dev.db to writable /tmp/dev.db so reads & prints never crash with 500.
  if (process.env.VERCEL === '1' || process.env.VERCEL === 'true') {
    const tmpDbPath = path.join(os.tmpdir(), 'erp-dev.db');
    if (!fs.existsSync(tmpDbPath)) {
      const candidates = [
        path.join(process.cwd(), 'prisma', 'dev.db'),
        path.join(process.cwd(), 'dev.db'),
      ];
      const sourceDb = candidates.find((p) => fs.existsSync(p));
      if (sourceDb) {
        fs.copyFileSync(sourceDb, tmpDbPath);
      }
    }
    const tmpUrl = `file:${tmpDbPath}`;
    process.env.DATABASE_URL = tmpUrl;
    return { url: tmpUrl, mode: 'ephemeral-sqlite' };
  }

  const localUrl = remoteUrl || 'file:./dev.db';
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = localUrl;
  }
  return { url: localUrl, mode: 'local-sqlite' };
}

const { url: resolvedDbUrl, mode: resolvedStorageMode } = resolveDatabaseConfig();

const globalForPrisma = global as unknown as {
  prisma: PrismaClient;
  sqliteOptimized?: boolean;
};

export const db =
  globalForPrisma.prisma ||
  new PrismaClient({
    datasources: {
      db: {
        url: resolvedDbUrl,
      },
    },
    log: ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;

export function getStorageMode(): StorageMode {
  return resolvedStorageMode;
}

// High-speed SQLite Optimization for sub-millisecond database queries (only when using SQLite file DB)
if (!globalForPrisma.sqliteOptimized && process.env.NODE_ENV !== 'test') {
  globalForPrisma.sqliteOptimized = true;
  if (resolvedDbUrl.startsWith('file:')) {
    (async () => {
      try {
        await db.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
        await db.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
        await db.$queryRawUnsafe('PRAGMA temp_store = MEMORY;');
        await db.$queryRawUnsafe('PRAGMA cache_size = -64000;');
        await db.$queryRawUnsafe('PRAGMA mmap_size = 268435456;');
        await db.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
        await db.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
      } catch {}
    })();
  }
}
