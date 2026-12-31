/** Products with a picture at public/logos/<id>.svg, or .webp where the brand gives no vector. The others show their first letter. */
const vector = new Set([
  "adobe-creative-cloud", "canva", "capcut", "chatgpt", "claude", "coursera",
  "disney-plus", "duolingo", "edx", "elevenlabs", "expressvpn", "gemini",
  "grammarly", "grok", "higgsfield", "linkedin", "linkedin-premium", "lovable",
  "microsoft-office-365", "muse-ai", "netflix", "nordvpn", "notion-ai", "overleaf",
  "peacock", "picsart", "prime-video", "proton-vpn", "rakuten-viki", "replit",
  "surfshark", "tradingview", "vidiq", "windows-10-11-pro", "zoom",
]);
const raster = new Set([
  "academi-cx", "biorender", "chaupal", "copyleaks", "curiosity-stream", "epidemic-sound",
  "heygen", "hma-vpn", "itop-vpn", "jenni-ai", "kalakar", "originality-ai",
  "paperpal", "quillbot", "scispace", "scite", "stealthwriter", "undetectable-ai",
]);

export const logoOf = (id: string) => (vector.has(id) ? `/logos/${id}.svg` : raster.has(id) ? `/logos/${id}.webp` : null);

/** Vector logos without their square, at public/logos/marks/<id>.svg. All share one canvas of 100 by 64, which `wide` ones fill from side to side. */
const marks = new Set([
  "adobe-creative-cloud", "canva", "capcut", "chatgpt", "claude", "coursera", "elevenlabs", "expressvpn", "gemini",
  "grammarly", "grok", "lovable", "microsoft-office-365", "muse-ai", "netflix", "nordvpn",
  "notion-ai", "overleaf", "picsart", "proton-vpn", "rakuten-viki", "replit", "surfshark",
  "windows-10-11-pro", "zoom",
]);
const wide = new Set(["tradingview", "vidiq"]);
/** Squares with a colour of their own. The others stand on white. */
const solid = new Set([
  "academi-cx", "biorender", "duolingo", "epidemic-sound", "higgsfield", "hma-vpn",
  "linkedin", "linkedin-premium", "originality-ai", "quillbot", "undetectable-ai",
]);

/** How a logo stands on the white plate of a product's card. */
export const plateOf = (id: string) =>
  marks.has(id) || wide.has(id) ? { mark: `/logos/marks/${id}.svg`, fit: wide.has(id) ? "wide" : "mark" }
    : { mark: null, fit: solid.has(id) || !logoOf(id) ? "solid" : "white" };

/** The waves at the top of the cards, at public/tickets/<name>-light.webp and -dark.webp, by the brand's colour. */
const waves: Record<string, string[]> = {
  chatgpt: ["chatgpt", "duolingo", "grammarly", "higgsfield", "kalakar", "overleaf", "proton-vpn", "quillbot", "surfshark"],
  netflix: ["netflix", "adobe-creative-cloud", "chaupal", "expressvpn"],
  canva: ["canva", "heygen", "jenni-ai"],
  claude: ["claude", "curiosity-stream", "replit"],
  nordvpn: [
    "nordvpn", "biorender", "copyleaks", "coursera", "disney-plus", "hma-vpn", "itop-vpn", "linkedin", "linkedin-premium",
    "muse-ai", "paperpal", "prime-video", "rakuten-viki", "scite", "windows-10-11-pro", "zoom",
  ],
  gemini: ["gemini", "lovable", "peacock", "scispace"],
  "microsoft-office-365": ["microsoft-office-365", "originality-ai", "picsart"],
};
const waveById = new Map(Object.entries(waves).flatMap(([wave, ids]) => ids.map((id) => [id, wave])));

/** Black and white brands, and products added later, get the grey one. */
export const waveOf = (id: string) => `/tickets/${waveById.get(id) ?? "capcut"}`;
