import "server-only";
import postgres from "postgres";

const store = globalThis as unknown as { tamSql?: postgres.Sql };

/** One small pool for each server. `prepare: false` suits Supabase's transaction pooler. */
export function db(): postgres.Sql {
  if (!store.tamSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    store.tamSql = postgres(url, { max: 5, idle_timeout: 20, connect_timeout: 10, prepare: false });
  }
  return store.tamSql;
}
