import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env.local' });

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  schemaFilter: ['cms'],
  migrations: { schema: 'cms', table: '__drizzle_migrations' },
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED! },
});
