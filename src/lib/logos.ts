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
