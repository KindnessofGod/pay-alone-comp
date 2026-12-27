import { describe, expect, it } from "vitest";
import { understand, type Ask } from "./understand";

const fake = (reply: string | Error) => {
  const seen: string[] = [];
  const llm = async (prompt: string) => {
    seen.push(prompt);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { llm, seen };
};
const go = (text: string, ask: Ask, reply: string | Error) => {
  const f = fake(reply);
  return understand({ text, ask, lang: "en" }, [f.llm]).then((r) => ({ ...r, seen: f.seen }));
};

describe("understand: the AI reads the whole sentence, words are only a backup", () => {
  it("uses the AI's reading, with the question and the whole sentence in the prompt", async () => {
    const r = await go("No problem, send the money.", "request", '{"meaning":"pay"}');
    expect(r).toMatchObject({ meaning: "pay", by: "ai" });
    expect(r.seen[0]).toContain("No problem, send the money.");
    expect(r.seen[0]).toMatch(/pay/i);
  });
  it("a sentence the word rule gets wrong is read right by the AI", async () => {
    // Word rule: "pay" appears, but the customer refuses.
    const r = await go("I don't think I want to pay this one", "request", '{"meaning":"refuse"}');
    expect(r.meaning).toBe("refuse");
  });
  it("reads a savings amount from the AI as whole naira", async () => {
    const r = await go("Yeah, put two thousand five hundred aside for me", "else", '{"meaning":"save","amount_naira":2500}');
    expect(r).toMatchObject({ meaning: "save", amountNaira: "2500", by: "ai" });
  });
  it("a save without a clear whole amount is unclear (asked again), never guessed", async () => {
    expect((await go("save some money", "home", '{"meaning":"save","amount_naira":null}')).meaning).toBe("unclear");
    expect((await go("save 2.5", "home", '{"meaning":"save","amount_naira":2.5}')).meaning).toBe("unclear");
    expect((await go("save a lot", "home", '{"meaning":"save","amount_naira":-5}')).meaning).toBe("unclear");
  });
  it("a meaning that does not belong to the question is not trusted: the word backup decides", async () => {
    const r = await go("no", "confirm", '{"meaning":"pay"}');
    expect(r).toMatchObject({ meaning: "no", by: "words" });
  });
  it("when the AI is down, the word rule is the backup", async () => {
    const r = await go("No problem, send the money.", "request", new Error("timeout"));
    expect(r).toMatchObject({ meaning: "pay", by: "words" });
    const s = await go("put 5,000 naira in my savings", "home", new Error("down"));
    expect(s).toMatchObject({ meaning: "save", amountNaira: "5000", by: "words" });
  });
  it("tries the next AI before falling back to words", async () => {
    const a = fake(new Error("down"));
    const b = fake('{"meaning":"no"}');
    const r = await understand({ text: "nah I'm good", ask: "else", lang: "en" }, [a.llm, b.llm]);
    expect(r).toMatchObject({ meaning: "no", by: "ai" });
  });
  it("silence is unclear without calling any AI", async () => {
    const r = await go("  ", "request", '{"meaning":"pay"}');
    expect(r).toMatchObject({ meaning: "unclear" });
    expect(r.seen).toHaveLength(0);
  });
  it("broken JSON from the AI falls back to words", async () => {
    expect((await go("yes", "confirm", "sure thing")).meaning).toBe("yes");
  });
});

describe("understand: the business demo's sales and costs", () => {
  it("reads a sale in the customer's own words", async () => {
    const r = await go("Mama Tunde just took two bags of rice, she paid seventy-eight thousand", "biz", '{"meaning":"sale","item":"bags of rice","qty":2,"amount":"78000"}');
    expect(r).toMatchObject({ meaning: "sale", item: "bags of rice", qty: 2, amount: "78000", by: "ai" });
  });
  it("reads a cost", async () => {
    const r = await go("transport cost me five k today", "biz", '{"meaning":"expense","item":"transport","amount":"5000"}');
    expect(r).toMatchObject({ meaning: "expense", item: "transport", amount: "5000" });
  });
  it("a sale or cost without a clean amount is unclear, never guessed", async () => {
    expect((await go("I sold rice", "biz", '{"meaning":"sale","item":"rice","qty":1,"amount":null}')).meaning).toBe("unclear");
    expect((await go("spent 5k", "biz", '{"meaning":"expense","item":"x","amount":"5,000.555"}')).meaning).toBe("unclear");
    expect((await go("sold 0.5 bags for 10k", "biz", '{"meaning":"sale","item":"rice","qty":0.5,"amount":"10000"}')).meaning).toBe("unclear");
  });
  it("questions need no amount", async () => {
    expect((await go("am I making money this week?", "biz", '{"meaning":"profit"}')).meaning).toBe("profit");
    expect((await go("how much garri remain?", "biz", '{"meaning":"stock","item":"garri"}'))).toMatchObject({ meaning: "stock", item: "garri" });
  });
  it("word rules are the backup when the AI is down", async () => {
    const r = await go("I sold 2 bags of rice for 78k", "biz", new Error("down"));
    // The page then runs its own word rules (they know the currency), so only the kind comes back.
    expect(r).toMatchObject({ meaning: "sale", by: "words" });
  });
});
