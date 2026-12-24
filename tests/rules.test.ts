import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { dict } from "@/lib/i18n";
import { orderToken, readToken } from "@/lib/links";
import { convert, format } from "@/lib/money";
import { cleanImage } from "@/lib/receipts";
import { cleanPhone, cleanTx, okEmail, okPhone, okTx } from "@/lib/validate";

describe("money", () => {
  it("converts riyals at each rate", () => {
    expect(convert(30, 140, 0)).toBe(4200);
    expect(convert(30, 425, 0)).toBe(12750);
    expect(convert(30, 0.98, 2)).toBe(29.4);
    expect(convert(30, 0.082, 3)).toBe(2.46);
  });
  it("rounds halves up without floating point drift", () => {
    expect(convert(1.01, 0.5, 2)).toBe(0.51);
    expect(convert(8.1, 0.103, 3)).toBe(0.834);
  });
  it("prints amounts", () => {
    expect(format(12750, 0, "ر.ي")).toBe("12,750 ر.ي");
    expect(format(29.4, 2, "AED")).toBe("29.40 AED");
    expect(format(30, 2, "SAR")).toBe("30 SAR");
  });
});

describe("fields", () => {
  it("reads Arabic digits", () => {
    expect(cleanTx("٧٧١٢٠-٤٥٨")).toBe("77120458");
    expect(cleanPhone("٠٠٩٦٧ ٧٧١ ٢٣٤ ٥٦٧")).toBe("+967771234567");
  });
  it("accepts and refuses", () => {
    expect(okTx("TRX77120")).toBe(true);
    expect(okTx("1234")).toBe(false);
    expect(okTx("ABCDEF")).toBe(false);
    expect(okPhone("+967771234567")).toBe(true);
    expect(okPhone("771234567")).toBe(false);
    expect(okEmail("a@b.co")).toBe(true);
    expect(okEmail("a@b")).toBe(false);
  });
});

describe("order links", () => {
  const id = "0b9f3c1e-8d3a-4c62-9d0e-3f6f1f1d2a77";
  it("round-trips, and refuses any change", () => {
    const token = orderToken(id);
    expect(readToken(token)).toBe(id);
    expect(readToken(`1${token.slice(1)}`)).toBeNull();
    expect(readToken(token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(readToken(id)).toBeNull();
  });
});

describe("receipt pictures", () => {
  it("keeps pictures, drops their hidden data, refuses the rest", async () => {
    const photo = await sharp({ create: { width: 3000, height: 4000, channels: 3, background: "white" } })
      .withExif({ IFD0: { Copyright: "secret" } }).jpeg().toBuffer();
    const clean = await cleanImage(photo);
    const meta = await sharp(clean!).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.height).toBeLessThanOrEqual(2600);
    expect(await cleanImage(Buffer.from("<script>alert(1)</script>"))).toBeNull();
    expect(await cleanImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).toBeNull();
  });
});

describe("languages", () => {
  it("has a title for every order state in both", () => {
    expect(Object.keys(dict.en.status)).toEqual(Object.keys(dict.ar.status));
  });
});
