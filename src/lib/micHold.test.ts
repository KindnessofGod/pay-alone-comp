import { describe, expect, it } from "vitest";
import { micHold } from "./micHold";

describe("micHold: the agent never hears the PIN", () => {
  it("mutes while held and opens again after", () => {
    const calls: boolean[] = [];
    const h = micHold((m) => calls.push(m));
    h.hold(true);
    h.hold(false);
    expect(calls).toEqual([true, false]);
  });
  it("a voice gate cannot reopen the mic while the PIN is open", () => {
    const calls: boolean[] = [];
    const h = micHold((m) => calls.push(m));
    h.hold(true);
    h.gate(false);
    expect(calls.at(-1)).toBe(true);
    h.hold(false);
    h.gate(true);
    expect(calls.at(-1)).toBe(true);
    h.gate(false);
    expect(calls.at(-1)).toBe(false);
  });
  it("after a mic refresh the hold is put back", () => {
    const calls: boolean[] = [];
    const h = micHold((m) => calls.push(m));
    h.reapply();
    expect(calls).toEqual([]);
    h.hold(true);
    h.reapply();
    expect(calls).toEqual([true, true]);
    expect(h.held()).toBe(true);
  });
});
