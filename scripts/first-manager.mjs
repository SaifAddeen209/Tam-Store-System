// Creates the first manager and prints a one-time link to choose a password.
// Usage: node scripts/first-manager.mjs name@example.com "Name"
import { createHash, randomBytes } from "node:crypto";
import postgres from "postgres";

const [email, name] = process.argv.slice(2);
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
if (!email?.includes("@") || !name) throw new Error('Usage: npm run staff:first -- name@example.com "Name"');
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const [{ n }] = await sql`select count(*)::int as n from staff where active and role = 'manager' and password_hash is not null`;
if (n) {
  console.error("A manager already exists. Add people from the staff page.");
  process.exitCode = 1;
} else {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("base64url");
  await sql`insert into staff (name, email, role, invite_hash, invite_expires_at)
    values (${name}, ${email.trim().toLowerCase()}, 'manager', ${hash}, now() + interval '48 hours')
    on conflict (email) do update set role = 'manager', active = true, invite_hash = excluded.invite_hash, invite_expires_at = excluded.invite_expires_at`;
  console.log(`${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/admin/join/${token}`);
}
await sql.end();
