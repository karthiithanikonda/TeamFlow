import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: {
    // A placeholder keeps `prisma generate` working where no database is configured (CI builds, Docker).
    url: process.env.DATABASE_URL ?? 'postgresql://localhost:5432/teamflow',
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
