import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export type Db = PrismaClient;

export function createDb(connectionString: string): Db {
  if (!connectionString) throw new Error('DATABASE_URL is not set — copy .env.example to .env');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
