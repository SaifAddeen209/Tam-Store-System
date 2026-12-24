import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const loginEnabled = Boolean(url && key);

export async function authClient() {
  const jar = await cookies();
  return createServerClient(url!, key!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) jar.set(c.name, c.value, c.options);
        } catch {
          // A page cannot set cookies. proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

export async function getUser(): Promise<{ id: string; email: string | null } | null> {
  if (!loginEnabled) return null;
  const { data } = await (await authClient()).auth.getUser();
  return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
}
