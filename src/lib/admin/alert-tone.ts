/**
 * The critical alert sound of the Clinical safety tab.
 *
 * The tab used to hold an <audio> element with a data: address. The admin
 * pages' security policy allows no data: media, so the browser blocked it and
 * reported a violation each time the tab opened, and each report opened a
 * security incident. The address also held a WAV header with no samples, so it
 * could not have made a sound. A tone made with Web Audio needs no media
 * address, so the policy stays as strict as it is.
 */

/** The parts of an AudioContext this file uses. */
export type ToneContext = Pick<
  AudioContext,
  | "createOscillator"
  | "createGain"
  | "destination"
  | "currentTime"
  | "state"
  | "resume"
  | "close"
>;

export interface AlertTone {
  /**
   * Gets the sound ready. Call it from the press that turns the sound on: a
   * browser starts audio only after the person has pressed something. False
   * when this browser cannot make the sound.
   */
  arm(): boolean;
  /** Two short tones. Silent until armed. */
  play(): void;
  close(): void;
}

const TONE_HZ = 880;
const TONE_SECONDS = 0.18;
const GAP_SECONDS = 0.1;
const VOLUME = 0.2;

function browserContext(): ToneContext | null {
  if (typeof window === "undefined") return null;
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return Context ? new Context() : null;
}

export function createAlertTone(
  makeContext: () => ToneContext | null = browserContext,
): AlertTone {
  let context: ToneContext | null = null;

  const tone = (ctx: ToneContext, at: number) => {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = TONE_HZ;
    // A short rise and fall, so the tone does not click.
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VOLUME, at + 0.02);
    gain.gain.linearRampToValueAtTime(0, at + TONE_SECONDS);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + TONE_SECONDS);
  };

  return {
    arm() {
      try {
        context ??= makeContext();
        if (!context) return false;
        if (context.state === "suspended") void context.resume();
        return true;
      } catch {
        context = null;
        return false;
      }
    },
    play() {
      if (!context) return;
      try {
        const start = context.currentTime;
        tone(context, start);
        tone(context, start + TONE_SECONDS + GAP_SECONDS);
      } catch {
        // A sound that cannot play must not break the page that shows the alert.
      }
    },
    close() {
      void context?.close().catch(() => {});
      context = null;
    },
  };
}
