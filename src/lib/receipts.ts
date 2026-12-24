import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const BUCKET = "receipts";
export const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB

/** Redraws the picture: drops hidden data such as location, and anything that is not a picture. */
export async function cleanImage(input: Buffer): Promise<Buffer | null> {
  try {
    const img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error" });
    const { format } = await img.metadata();
    if (!["jpeg", "png", "webp", "heif"].includes(format ?? "")) return null;
    return await img.rotate().resize(1800, 2600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return null;
  }
}

function bucket() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) return createClient(url, key, { auth: { persistSession: false } }).storage.from(BUCKET);
  if (process.env.VERCEL) throw new Error("Receipt storage is not configured");
  return null; // on a developer's machine: a folder
}

const local = (key: string) => path.join(process.cwd(), ".data", BUCKET, key);

export async function saveReceipt(orderId: string, image: Buffer): Promise<string> {
  const key = `${orderId}/${randomUUID()}.webp`;
  const b = bucket();
  if (b) {
    const { error } = await b.upload(key, image, { contentType: "image/webp" });
    if (error) throw error;
  } else {
    await mkdir(path.dirname(local(key)), { recursive: true });
    await writeFile(local(key), image);
  }
  return key;
}

export async function dropReceipt(key: string) {
  const b = bucket();
  if (b) await b.remove([key]);
  else await rm(local(key), { force: true });
}

export async function readReceipt(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const b = bucket();
  if (!b) return readFile(local(key)).then((f) => new Uint8Array(f), () => null);
  const { data } = await b.download(key);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}
