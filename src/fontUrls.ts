import barlow from "@fontsource/barlow/files/barlow-latin-400-normal.woff?url";
import barlowBold from "@fontsource/barlow/files/barlow-latin-700-normal.woff?url";
import plexMono from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff?url";
import plexMonoBold from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff?url";
import type { LabelFont } from "./model";

export const fontUrls: Record<LabelFont, string> = {
  Barlow: barlow,
  "Barlow Bold": barlowBold,
  "IBM Plex Mono": plexMono,
  "IBM Plex Mono Bold": plexMonoBold,
};
