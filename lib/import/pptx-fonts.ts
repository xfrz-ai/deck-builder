import { TEXT_FONT_FAMILIES } from "@/lib/text/text-utils";

// A PowerPoint font on one of the builder's fonts. A family the builder has
// stays; another one becomes the closest of them, by kind: geometric sans →
// Plus Jakarta Sans, other sans → Arial, serif → Georgia (Times-like →
// Times New Roman). Weights in the name ("Montserrat SemiBold") are kept.

export type ImportFontFamily = (typeof TEXT_FONT_FAMILIES)[number];

export interface MappedFont {
  family: ImportFontFamily;
  weight: number;
  // False when the family was replaced.
  exact: boolean;
}

const WEIGHT_WORDS: [RegExp, number][] = [
  [/\b(?:extra|ultra)\s*light\b/i, 200],
  [/\bthin\b|\bhairline\b/i, 100],
  [/\blight\b/i, 300],
  [/\b(?:semi|demi)\s*bold\b/i, 600],
  [/\b(?:extra|ultra)\s*bold\b|\bheavy\b|\bblack\b/i, 800],
  [/\bbold\b/i, 700],
  [/\bmedium\b/i, 500],
  [/\b(?:regular|normal|book|roman)\b/i, 400],
];

const GEOMETRIC = /montserrat|poppins|gilroy|futura|avenir|gotham|proxima|dm sans|manrope|outfit|urbanist|sora|lexend|nunito|quicksand|product sans|google sans|circular|raleway|work sans|jakarta|figtree|plus jakarta|mulish|be vietnam|red hat|space grotesk|syne|clash|satoshi|general sans/i;
const TIMES = /times|tinos|liberation serif|nimbus roman/i;
const SERIF = /serif|georgia|cambria|garamond|playfair|merriweather|lora|baskerville|abhaya|antiqua|palatino|didot|bodoni|constantia|crimson|cormorant|caslon|minion|spectral|libre caslon|bitter|domine|charter|rockwell|book|serif/i;
const SANS_HINT = /sans|grotesk|gothic|helvetica|arial|calibri|segoe|roboto|open sans|lato|verdana|tahoma|trebuchet|source|noto|ubuntu|fira|pt sans|candara|corbel|century gothic|franklin|myriad|frutiger|univers|din|barlow|rubik|karla|heebo|archivo|ibm plex|inter/i;

function baseName(name: string) {
  return name
    .replace(/\b(?:extra|ultra|semi|demi)\s*(?:light|bold)\b/gi, "")
    .replace(/\b(?:thin|hairline|light|medium|regular|normal|book|bold|heavy|black|italic|oblique)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function snapWeight(weight: number) {
  if (weight >= 700) return 700;
  if (weight >= 600) return 600;
  if (weight >= 500) return 500;
  return 400;
}

export function mapFont(name: string | undefined): MappedFont {
  const original = (name ?? "").trim();
  const weight = snapWeight(WEIGHT_WORDS.find(([pattern]) => pattern.test(original))?.[1] ?? 400);
  const base = baseName(original) || original;
  const exact = TEXT_FONT_FAMILIES.find((family) => family.toLowerCase() === base.toLowerCase());
  if (exact) return { family: exact, weight, exact: true };

  if (/^inter\b/i.test(base)) return { family: "Inter", weight, exact: false };
  if (/^arial\b|helvetica|liberation sans|arimo|nimbus sans/i.test(base)) return { family: "Arial", weight, exact: false };
  if (GEOMETRIC.test(base)) return { family: "Plus Jakarta Sans", weight, exact: false };
  if (TIMES.test(base)) return { family: "Times New Roman", weight, exact: false };
  if (!/sans/i.test(base) && SERIF.test(base) && !SANS_HINT.test(base)) return { family: "Georgia", weight, exact: false };
  return { family: "Arial", weight, exact: false };
}
