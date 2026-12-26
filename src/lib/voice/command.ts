// The demo's spoken commands from the home screen. Only savings for now: "put 5,000 in my savings".
// It only reads the amount; the payment itself is still read back from the wallet's quote and needs the PIN.

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, a: 1,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, k: 1000, million: 1_000_000 };

/** Whole naira as a string, or null. Reads "5,000", "5k", "1.5 million" and "two thousand five hundred". */
function amountIn(text: string): number | null {
  const t = text.toLowerCase().replace(/₦/g, " ").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/(\d)(k)\b/g, "$1 k").replace(/-/g, " ");
  const words = t.split(/[^a-z0-9.]+/).filter(Boolean);
  let total = 0, current = 0, seen = false;
  for (const w of words) {
    if (/^\d+(\.\d+)?$/.test(w)) { current += Number(w); seen = true; continue; }
    if (w in UNITS && (w !== "a" || seen === false)) { if (w !== "a") seen = true; current += UNITS[w]; continue; }
    if (w in SCALES && (seen || current > 0)) {
      const s = SCALES[w];
      if (s === 100) current = (current || 1) * 100;
      else { total += (current || 1) * s; current = 0; }
      seen = true;
      continue;
    }
    if (w === "and") continue;
    if (seen && w !== "naira") { total += current; current = 0; }
  }
  const n = Math.round(total + current);
  return seen && n > 0 ? n : null;
}

export function saveCommand(text: string): string | null {
  if (!/\bsav(e|es|ing|ings)\b/i.test(text)) return null;
  const n = amountIn(text);
  return n ? String(n) : null;
}

/** The answer to "Do you want to do anything else?". A no wins over a yes word ("okay, no"). */
export function replyOf(text: string): "yes" | "no" | "save" | "unclear" {
  if (saveCommand(text)) return "save";
  const t = text.toLowerCase().replace(/\bno (problem|problems|wahala|worries|worry)\b/g, " okay ");
  if (/\b(no|nope|nah|nothing|not|don'?t|do not|done|that'?s all|that is all|bye|goodbye|stop)\b/.test(t)) return "no";
  if (/\b(yes|yeah|yea|yep|ok|okay|sure|please|i do|go on|another)\b/.test(t)) return "yes";
  return "unclear";
}
