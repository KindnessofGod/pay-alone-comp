import { fail, ok, requireCustomer, voiceJar } from "@/lib/http";
import { voiceGrant } from "@/lib/voice/entitlement";
import { recordUsage } from "@/lib/usage";
import { transcribe } from "@/lib/voice/providers";
import { isLang, type Lang } from "@/lib/voice/sentences";
import { understand, type Ask, type Understood } from "@/lib/voice/understand";

const MAX_BYTES = 1_000_000; // about 30 seconds of 16 kHz mono; an answer is a word or two

/**
 * Hears the customer's spoken answer (a short WAV recording), then AI reads the whole sentence in the
 * context of the question (?ask=request|else|home; word rules only if every AI is down). It changes
 * nothing: the page decides what to do, and "pay" only opens the fingerprint or PIN choice. The
 * recording is not stored.
 */
export async function POST(req: Request) {
  try {
    const customer = await requireCustomer();
    const grant = await voiceGrant(customer, await voiceJar(), "listen");
    if ("denied" in grant) return ok({ intent: "unclear", heard: "", unavailable: true, locked: true });
    if (grant.who !== "owner") await recordUsage(req, "listen");
    const q = new URL(req.url).searchParams;
    const lang: Lang = isLang(q.get("lang")) ? (q.get("lang") as Lang) : "en";
    const ask: Ask = (["request", "else", "home"] as const).find((a) => a === q.get("ask")) ?? "request";
    const read = (t: string): Promise<Understood> => understand({ text: t, ask, lang });
    const wav = new Uint8Array(await req.arrayBuffer());
    if (wav.byteLength < 44 || wav.byteLength > MAX_BYTES) return ok({ intent: "unclear", heard: "" });
    try {
      const opts = grant.who === "byok" ? { elevenKey: grant.elevenKey } : {};
      let { text, provider } = await transcribe(wav, lang, opts);
      let got = await read(text);
      // Short answers only; logged so a missed answer can be traced by time. Never PINs: those are typed.
      console.log("listen:", JSON.stringify({ provider, ask, meaning: got.meaning, by: got.by, heard: text.slice(0, 80) }));
      if (got.meaning === "unclear" && !opts.elevenKey) {
        // A second service hears the same recording before the customer is asked to repeat (25 Dec: "pay" came back as "Pipi").
        const second = await transcribe(wav, lang, { skip: [provider] }).catch(() => null);
        const again = second?.text.trim() ? await read(second.text) : null;
        if (second && again) console.log("listen (second):", JSON.stringify({ provider: second.provider, meaning: again.meaning, by: again.by, heard: second.text.slice(0, 80) }));
        if (second && again && again.meaning !== "unclear") {
          text = second.text;
          provider = second.provider;
          got = again;
        }
      }
      return ok({ intent: got.meaning, amountNaira: got.amountNaira, by: got.by, heard: text.slice(0, 200), provider });
    } catch (e) {
      console.error("listening failed:", e instanceof Error ? e.message : "unknown");
      return ok({ intent: "unclear", heard: "", unavailable: true });
    }
  } catch (e) {
    return fail(e);
  }
}
