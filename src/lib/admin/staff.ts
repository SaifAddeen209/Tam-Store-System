import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type postgres from "postgres";
import { db } from "../db";
import { Refusal } from "./result";

export type Role = "manager" | "reviewer" | "activator";
export type Staff = { id: number; name: string; email: string; role: Role };
export const roleNames: Record<Role, string> = { manager: "المدير", reviewer: "مراجع الدفع", activator: "موظف التفعيل" };

const COOKIE = "tam_staff";
const SESSION_DAYS = 14;
const INVITE_HOURS = 48;
const hash = (token: string) => createHash("sha256").update(token).digest("base64url");
const newToken = () => randomBytes(32).toString("base64url");

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((done, fail) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : done(k))));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}
async function checkPassword(password: string, saved: string | null) {
  // Works as long for an unknown email as for a known one.
  const [salt, key] = (saved ?? `${"A".repeat(22)}.${"A".repeat(43)}`).split(".").map((p) => Buffer.from(p, "base64url"));
  return timingSafeEqual(await derive(password, salt), key) && saved !== null;
}

export async function log(sql: postgres.Sql | postgres.TransactionSql, staffId: number, action: string, target: string | null, data: postgres.JSONValue = {}) {
  const [row] = await sql<{ id: number }[]>`
    insert into audit_log (staff_id, action, target, data) values (${staffId}, ${action}, ${target}, ${sql.json(data)}) returning id::int`;
  return row.id;
}

/** Checks a sign-in and returns a session token, or the reason it failed. */
export async function login(email: string, password: string, ipHash: string): Promise<{ token: string } | { error: string }> {
  const sql = db();
  const keys = [`ip:${ipHash}`, `who:${email}:${ipHash}`, `mail:${email}`];
  const limits = [30, 8, 60];
  const tries = await sql<{ key: string; n: number }[]>`
    select key, count(*)::int as n from login_attempts where key = any(${keys}) and at > now() - interval '15 minutes' group by key`;
  if (tries.some((t) => t.n >= limits[keys.indexOf(t.key)])) return { error: "محاولات كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const [person] = await sql<{ id: number; password_hash: string | null; active: boolean }[]>`
    select id::int, password_hash, active from staff where email = ${email}`;
  if (!(await checkPassword(password, person?.password_hash ?? null)) || !person.active) {
    await sql`insert into login_attempts ${sql(keys.map((key) => ({ key })))}`;
    return { error: "البريد أو كلمة المرور غير صحيحة." };
  }
  await sql`delete from login_attempts where key = ${keys[1]}`;
  return { token: await openSession(sql, person.id) };
}

async function openSession(sql: postgres.Sql | postgres.TransactionSql, staffId: number) {
  const token = newToken();
  await sql`insert into staff_sessions (token_hash, staff_id, expires_at)
    values (${hash(token)}, ${staffId}, now() + ${`${SESSION_DAYS} days`}::interval)`;
  return token;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86400,
  });
}

export async function staffByToken(token: string): Promise<Staff | null> {
  const [s] = await db()<Staff[]>`
    select s.id::int, s.name, s.email, s.role from staff_sessions x join staff s on s.id = x.staff_id
    where x.token_hash = ${hash(token)} and x.expires_at > now() and s.active`;
  return s ?? null;
}

/** The signed-in staff member. Read once for each request. */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? staffByToken(token) : null;
});

/** For pages: sends strangers to sign-in, and staff without the role to their own first page. */
export async function requireStaff(...roles: Role[]): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login");
  if (roles.length && !roles.includes(staff.role)) redirect("/admin");
  return staff;
}

export async function closeSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db()`delete from staff_sessions where token_hash = ${hash(token)}`;
  jar.delete(COOKIE);
}

/** A link that lets one person choose their own password, once. */
async function invite(sql: postgres.Sql | postgres.TransactionSql, id: number) {
  const token = newToken();
  await sql`update staff set invite_hash = ${hash(token)}, invite_expires_at = now() + ${`${INVITE_HOURS} hours`}::interval where id = ${id}`;
  return `/admin/join/${token}`;
}

export async function addStaff(by: Staff, input: { name: string; email: string; role: Role }) {
  return db().begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      insert into staff (name, email, role) values (${input.name}, ${input.email}, ${input.role})
      on conflict (email) do nothing returning id::int`;
    if (!row) throw new Refusal("هذا البريد مسجّل لموظف آخر.");
    await log(tx, by.id, "staff.add", input.name, { role: input.role });
    return invite(tx, row.id);
  });
}

export async function resetStaff(by: Staff, id: number) {
  return db().begin(async (tx) => {
    const [row] = await tx<{ name: string }[]>`update staff set password_hash = null where id = ${id} and active returning name`;
    if (!row) throw new Refusal("هذا الموظف موقوف.");
    await tx`delete from staff_sessions where staff_id = ${id}`;
    await log(tx, by.id, "staff.reset", row.name);
    return invite(tx, id);
  });
}

export async function updateStaff(by: Staff, id: number, input: { role: Role; active: boolean }) {
  await db().begin(async (tx) => {
    // Locking every manager keeps two managers from removing each other.
    const managers = await tx<{ id: number }[]>`select id::int from staff where role = 'manager' and active order by id for update`;
    if ((input.role !== "manager" || !input.active) && managers.every((m) => m.id === id))
      throw new Refusal("لا بد من مدير واحد على الأقل.");
    const [row] = await tx<{ name: string }[]>`
      update staff set role = ${input.role}, active = ${input.active} where id = ${id} returning name`;
    if (!row) throw new Refusal("لم نجد هذا الموظف.");
    if (!input.active) await tx`delete from staff_sessions where staff_id = ${id}`;
    await log(tx, by.id, "staff.update", row.name, input);
  });
}

export const listStaff = () => db()<(Staff & { active: boolean; ready: boolean; telegram: boolean })[]>`
  select id::int, name, email, role, active, password_hash is not null as ready, telegram_chat_id is not null as telegram
  from staff order by active desc, id`;

export async function invitedStaff(token: string) {
  const [s] = await db()<{ id: number; name: string; email: string }[]>`
    select id::int, name, email from staff where invite_hash = ${hash(token)} and invite_expires_at > now() and active`;
  return s ?? null;
}

export async function acceptInvite(token: string, password: string): Promise<string> {
  if (password.length < 10) throw new Refusal("اكتب 10 خانات أو أكثر.");
  const password_hash = await hashPassword(password);
  return db().begin(async (tx) => {
    const [s] = await tx<{ id: number; name: string }[]>`
      update staff set password_hash = ${password_hash}, invite_hash = null, invite_expires_at = null
      where invite_hash = ${hash(token)} and invite_expires_at > now() and active returning id::int, name`;
    if (!s) throw new Refusal("انتهى هذا الرابط. اطلب من المدير رابطًا جديدًا.");
    await log(tx, s.id, "staff.join", s.name);
    return openSession(tx, s.id);
  });
}
