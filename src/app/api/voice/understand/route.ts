import { body, fail, ok } from "@/lib/http";
import { recordUsage } from "@/lib/usage";
import { isLang, type Lang } from "@/lib/voice/sentences";
import { understand, type Ask } from "@/lib/voice/understand";

const ASKS: Ask[] = ["request", "else", "home", "confirm", "biz"];

/**
 * Reads a sentence the browser's own speech recognition heard (or the business demo's answer) with AI,
 * in the context of the question the app asked. It changes nothing: the page decides, "pay" only opens the
 * fingerprint or PIN choice, and anything unclear is asked again. Capped per IP each hour. The text is not stored.
 */
export async function POST(req: Request) {
  try {
    await recordUsage(req, "understand");
    const b = await body(req);
    const text = typeof b.text === "string" ? b.text.slice(0, 300) : "";
    const ask = ASKS.includes(b.ask as Ask) ? (b.ask as Ask) : "request";
    const lang: Lang = isLang(b.lang) ? b.lang : "en";
    const appSaid = typeof b.appSaid === "string" ? b.appSaid.slice(0, 300) : undefined;
    const r = await understand({ text, ask, lang, appSaid });
    console.log("understand:", JSON.stringify({ ask, meaning: r.meaning, by: r.by, heard: text.slice(0, 80) }));
    return ok(r);
  } catch (e) {
    return fail(e);
  }
}
