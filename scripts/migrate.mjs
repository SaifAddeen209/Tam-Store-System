// Applies supabase/migrations in order, once each. `--demo` also adds example data.
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const demo = process.argv.includes("--demo");
const local = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
if (demo && !local) throw new Error("Example data goes only into a local database");

const sql = postgres(url, { max: 1, onnotice: () => {} });
const root = new URL("../supabase/", import.meta.url);
await sql`create table if not exists _migrations (name text primary key, at timestamptz not null default now())`;
await sql`alter table _migrations enable row level security`;

async function run(name, file) {
  const [done] = await sql`select 1 from _migrations where name = ${name}`;
  if (done) return;
  const body = await readFile(file, "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(body);
    await tx`insert into _migrations (name) values (${name})`;
  });
  console.log("applied", name);
}

for (const f of (await readdir(new URL("migrations/", root))).filter((f) => f.endsWith(".sql")).sort())
  await run(f, new URL(`migrations/${f}`, root));
if (demo) await run("demo", new URL("seed/demo.sql", root));
await sql.end();
