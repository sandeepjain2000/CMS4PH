import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

/* Locally the URL comes from .env.local (DATABASE_URL). On Vercel the Neon integration
   stores it with a prefix (COMPETITION_DATABASE_URL). On AWS later, set DATABASE_URL. */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL || process.env.COMPETITION_DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
}

let instance: ReturnType<typeof create> | null = null;
const create = () => drizzle({ client: neon(databaseUrl()), schema });

// Created on first use, so building the app does not need a database connection
export function db() {
  if (!instance) instance = create();
  return instance;
}

export { schema };
