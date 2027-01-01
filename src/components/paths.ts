/** Where all the subscriptions are, whole or opened at one section. */
export const plansPath = (lang: string, section?: string) => `/${lang}/subscriptions${section ? `?section=${encodeURIComponent(section)}` : ""}`;
