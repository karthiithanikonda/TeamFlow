import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { env } from './env.js';

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: env.DATABASE_POOL_SIZE });

export const db = new PrismaClient({ adapter });

/** Either the client or an open transaction, so services can take part in a caller's transaction. */
export type Db = Prisma.TransactionClient;
