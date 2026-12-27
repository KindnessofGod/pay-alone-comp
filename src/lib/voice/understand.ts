// Reads what the customer said the way a person would: the whole sentence, in the context of the question
// the app just asked. An AI model does the reading ("No problem, send the money" is a yes; "I don't think I
// want to pay this one" is a no). The single-word rules (intent.ts, command.ts, bizdemo yesNo) are only the
// backup for when every AI is down or answers something that does not fit the question.
//
// Money safety does not depend on this: the answer is reduced to one label from a fixed list (plus a whole
// naira amount for savings). "pay" only opens the fingerprint or PIN choice, a savings amount is then quoted
// by the wallet and read back from the quote, and nothing moves without the fingerprint or PIN. Anything
// unclear makes the app ask again. Only the transcribed sentence is sent, never audio, and never a PIN
// (PINs are typed, and the live agent's microphone is shut while the PIN pad is open).
import { yesNo } from "../bizdemo";
import { replyOf, saveCommand } from "./command";
import { intentOf } from "./intent";
import type { Lang } from "./sentences";

export type Ask = "request" | "else" | "home" | "confirm";
export type Meaning = "pay" | "refuse" | "who" | "left" | "repeat" | "help" | "yes" | "no" | "save" | "unclear";
export type Understood = { meaning: Meaning; amountNaira?: string; by: "ai" | "words" | "none" };
/** One AI reader: takes the prompt, returns the model's raw text (JSON expected). Throws when it fails. */
export type Reader = (prompt: string) => Promise<string>;

const MAX_TEXT = 300;
const MAX_NAIRA = 100_000_000;

const ASKS: Record<Ask, { question: string; meanings: Meaning[]; guide: string }> = {
  request: {
    question: "A payment request is on screen. The app read it out and asked: Say pay to approve it, or no to refuse it.",
    meanings: ["pay", "refuse", "who", "left", "repeat", "help", "unclear"],
    guide:
      'pay = they want to approve this payment (e.g. "no problem, send the money", "go ahead", "okay pay am"). ' +
      'refuse = they do not want to pay (e.g. "I don\'t think I want to pay this", "not now", "abeg no"). ' +
      "who = they ask who is asking for the money. left = they ask how much is left of their limit or balance. " +
      "repeat = they ask the app to say it again. help = they ask what they can say or do. " +
      "unclear = anything else, mixed signals, or it sounds like the app's own voice read back.",
  },
  else: {
    question: "A payment just finished. The app asked: Do you want to do anything else? Say yes or no.",
    meanings: ["yes", "no", "save", "unclear"],
    guide:
      'yes = they want to do something more. no = they are finished (e.g. "no problem, I\'m good", "that\'s all, thanks"). ' +
      'save = they ask to put a specific amount into their savings ("put 2,000 in my savings"); give amount_naira as a whole number. ' +
      "unclear = anything else.",
  },
  home: {
    question: "The app asked: What would you like to do? In this demo it can put money into the customer's savings.",
    meanings: ["save", "unclear"],
    guide: 'save = they ask to put a specific amount into their savings; give amount_naira as a whole number ("5k" = 5000). unclear = anything else, or no amount given.',
  },
  confirm: {
    question: "Sophie, the accounting assistant, read back a sale or cost and asked: Shall I write it down? Say yes or no.",
    meanings: ["yes", "no", "unclear"],
    guide: 'yes = they want it written down. no = they do not (e.g. "no, that\'s wrong", "don\'t save it"). unclear = anything else.',
  },
};

export function promptFor(text: string, ask: Ask, lang: Lang, appSaid?: string): string {
  const a = ASKS[ask];
  return [
    "You read what a customer said to a voice payment app in Nigeria. They may speak English, Nigerian Pidgin, Yoruba, Igbo or Hausa, or mix them.",
    `Read the WHOLE sentence and its meaning in context. Never decide from one word: "no problem" can mean yes, "pay" inside "I won't pay" means no. Language hint: ${lang}.`,
    `Context: ${a.question}`,
    appSaid ? `The app's last words were: "${appSaid.slice(0, MAX_TEXT)}"` : "",
    `Choose one meaning: ${a.meanings.join(", ")}. ${a.guide}`,
    "When unsure, choose unclear: the app will simply ask again.",
    'Reply with JSON only: {"meaning": "<one meaning>", "amount_naira": <whole number or null>}',
    `The customer said: "${text}"`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Checks the model's answer against the question. Null means: do not trust it. */
function parse(raw: string, ask: Ask): Omit<Understood, "by"> | null {
  let j: { meaning?: unknown; amount_naira?: unknown };
  try {
    j = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  const m = j.meaning;
  if (typeof m !== "string" || !ASKS[ask].meanings.includes(m as Meaning)) return null;
  if (m !== "save") return { meaning: m as Meaning };
  const n = j.amount_naira;
  if (typeof n !== "number" || !Number.isInteger(n) || n <= 0 || n > MAX_NAIRA) return { meaning: "unclear" };
  return { meaning: "save", amountNaira: String(n) };
}

/** The old single-word rules, used only when no AI could read the sentence. */
function byWords(text: string, ask: Ask, lang: Lang): Omit<Understood, "by"> {
  if (ask === "request") return { meaning: intentOf(text, lang) };
  if (ask === "confirm") return { meaning: yesNo(text) ?? "unclear" };
  const amount = saveCommand(text);
  if (amount) return { meaning: "save", amountNaira: amount };
  if (ask === "home") return { meaning: "unclear" };
  return { meaning: replyOf(text) };
}

export async function understand(q: { text: string; ask: Ask; lang: Lang; appSaid?: string }, readers: Reader[] = defaultReaders()): Promise<Understood> {
  const text = q.text.trim().slice(0, MAX_TEXT);
  if (!text) return { meaning: "unclear", by: "none" };
  const prompt = promptFor(text, q.ask, q.lang, q.appSaid);
  for (const read of readers) {
    try {
      const got = parse(await read(prompt), q.ask);
      if (got) return { ...got, by: "ai" };
    } catch {
      // try the next reader
    }
  }
  return { ...byWords(text, q.ask, q.lang), by: "words" };
}

// ---------- the real readers (server only; keys from the environment, never logged) ----------

const TIMEOUT_MS = 3500;

async function chat(url: string, key: string | undefined, model: string, prompt: string, extra: Record<string, unknown>): Promise<string> {
  if (!key) throw new Error("no key");
  const send = async (more: Record<string, unknown>) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      return await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" }, ...more }),
        signal: ctl.signal,
      });
    } finally {
      clearTimeout(t);
    }
  };
  let res = await send(extra);
  if (res.status === 400 && Object.keys(extra).length) res = await send({}); // a setting this model does not take
  if (!res.ok) throw new Error(`reader ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const out = data.choices?.[0]?.message?.content;
  if (!out) throw new Error("empty");
  return out;
}

export function defaultReaders(): Reader[] {
  return [
    (p) => chat("https://api.openai.com/v1/chat/completions", process.env.OPENAI_API_KEY, process.env.OPENAI_UNDERSTAND_MODEL || "gpt-5.4-mini", p, { reasoning_effort: "none", max_completion_tokens: 80 }),
    (p) => chat("https://api.groq.com/openai/v1/chat/completions", process.env.GROQ_API_KEY, process.env.GROQ_UNDERSTAND_MODEL || "llama-3.3-70b-versatile", p, { temperature: 0, max_tokens: 80 }),
  ];
}
