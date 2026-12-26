import { describe, expect, it } from "vitest";
import { replyOf, saveCommand } from "./command";

describe("spoken savings command", () => {
  it("finds the naira amount to save", () => {
    expect(saveCommand("Put 5,000 in my savings.")).toBe("5000");
    expect(saveCommand("save 2000 naira")).toBe("2000");
    expect(saveCommand("Put ₦10,000 into savings")).toBe("10000");
    expect(saveCommand("save 5k")).toBe("5000");
    expect(saveCommand("put five thousand naira in my savings")).toBe("5000");
    expect(saveCommand("Save two thousand five hundred")).toBe("2500");
    expect(saveCommand("move 1.5 million to my savings")).toBe("1500000");
  });
  it("needs a savings word and an amount", () => {
    expect(saveCommand("send 5000 to Tunde")).toBeNull();
    expect(saveCommand("put money in my savings")).toBeNull();
    expect(saveCommand("")).toBeNull();
  });
});

describe("answer to: do you want to do anything else?", () => {
  it("hears yes, no, and a request said straight away", () => {
    expect(replyOf("Yes")).toBe("yes");
    expect(replyOf("yeah, okay")).toBe("yes");
    expect(replyOf("Sure please")).toBe("yes");
    expect(replyOf("No")).toBe("no");
    expect(replyOf("No, thank you")).toBe("no");
    expect(replyOf("nothing else")).toBe("no");
    expect(replyOf("I'm done, that's all")).toBe("no");
    expect(replyOf("Not now")).toBe("no");
    expect(replyOf("No problem")).toBe("yes");
    expect(replyOf("Yes, put 2,000 in my savings")).toBe("save");
    expect(replyOf("save 5000 naira")).toBe("save");
  });
  it("a no wins over a yes word, and noise is unclear", () => {
    expect(replyOf("okay no, I don't want anything")).toBe("no");
    expect(replyOf("banana")).toBe("unclear");
    expect(replyOf("")).toBe("unclear");
  });
});
