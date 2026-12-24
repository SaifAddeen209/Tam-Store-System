import { Alexandria, IBM_Plex_Sans_Arabic } from "next/font/google";

const display = Alexandria({ subsets: ["arabic", "latin"], weight: ["700", "800"], variable: "--font-display" });
const body = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-body" });
export const fonts = `${display.variable} ${body.variable}`;
