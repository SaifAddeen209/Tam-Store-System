/** Checks shared by the form and the server. */
export const latin = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

/** Letters and digits only, so one receipt always compares equal to itself. */
export const cleanTx = (v: string) => latin(v).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
export const cleanPhone = (v: string) => latin(v).trim().replace(/^00/, "+").replace(/[^\d+]/g, "").slice(0, 16);
export const cleanEmail = (v: string) => v.trim().toLowerCase().slice(0, 254);

export const okTx = (v: string) => /^[A-Z0-9]{5,40}$/.test(v) && /\d/.test(v);
export const okPhone = (v: string) => /^\+[1-9]\d{8,14}$/.test(v);
export const okEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
