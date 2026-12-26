/**
 * Holds the live agent's microphone shut while the PIN pad is open, so the agent (and its transcript)
 * never hears the digits the app reads into the earpiece or anything the customer says while typing.
 * Other mic switches (the voice lock gate) go through gate(), which cannot reopen a held mic.
 */
export function micHold(setMuted: (muted: boolean) => void) {
  let held = false;
  return {
    hold(on: boolean) {
      held = on;
      setMuted(on);
    },
    gate(muted: boolean) {
      setMuted(muted || held);
    },
    /** After the SDK reopens its input (mic refresh), shut it again if held. */
    reapply() {
      if (held) setMuted(true);
    },
    held: () => held,
  };
}
