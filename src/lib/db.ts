import "server-only";
import postgres from "postgres";

const store = globalThis as unknown as { tamSql?: postgres.Sql };

/**
 * One small pool for each server, set up for Supabase's transaction pooler: it has no prepared statements, and before
 * Supavisor 2.10 it never answers queries sent together on one connection. `query_timeout` turns any silence into an error.
 */
export function db(): postgres.Sql {
  if (!store.tamSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    store.tamSql = postgres(url, { max: 5, idle_timeout: 20, connect_timeout: 10, prepare: false, max_pipeline: 1, query_timeout: 15 });
  }
  return store.tamSql;
}
