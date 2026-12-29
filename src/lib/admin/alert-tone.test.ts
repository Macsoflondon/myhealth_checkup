import { describe, expect, it, vi } from "vitest";
import { createAlertTone, type ToneContext } from "./alert-tone";

function fakeContext(state: AudioContextState = "running") {
  const started: number[] = [];
  const stopped: number[] = [];
  const ramps: number[] = [];
  const context = {
    state,
    currentTime: 10,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createOscillator: () => ({
      type: "sine",
      frequency: { value: 0 },
      connect: vi.fn(),
      start: (at: number) => started.push(at),
      stop: (at: number) => stopped.push(at),
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: (value: number) => ramps.push(value),
      },
      connect: vi.fn(),
    }),
  };
  return {
    context: context as unknown as ToneContext,
    raw: context,
    started,
    stopped,
    ramps,
  };
}

describe("the critical alert tone", () => {
  it("is silent until the press that turns it on", () => {
    const fake = fakeContext();
    const make = vi.fn(() => fake.context);
    const tone = createAlertTone(make);
    tone.play();
    expect(make).not.toHaveBeenCalled();
    expect(fake.started).toEqual([]);
  });

  it("plays two short tones once armed", () => {
    const fake = fakeContext();
    const tone = createAlertTone(() => fake.context);
    expect(tone.arm()).toBe(true);
    tone.play();
    expect(fake.started).toHaveLength(2);
    expect(fake.started[0]).toBe(10);
    expect(fake.started[1]).toBeGreaterThan(fake.stopped[0]);
    // It rises to a quiet level and falls back to nothing.
    expect(Math.max(...fake.ramps)).toBeLessThanOrEqual(0.2);
    expect(fake.ramps.at(-1)).toBe(0);
  });

  it("wakes a browser that keeps audio asleep until a press", () => {
    const fake = fakeContext("suspended");
    const tone = createAlertTone(() => fake.context);
    tone.arm();
    expect(fake.raw.resume).toHaveBeenCalledTimes(1);
  });

  it("makes one audio context, however often it is armed", () => {
    const fake = fakeContext();
    const make = vi.fn(() => fake.context);
    const tone = createAlertTone(make);
    tone.arm();
    tone.arm();
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("says so when the browser cannot make the sound", () => {
    expect(createAlertTone(() => null).arm()).toBe(false);
    expect(
      createAlertTone(() => {
        throw new Error("not allowed");
      }).arm(),
    ).toBe(false);
  });

  it("never throws from play, and goes quiet once closed", () => {
    const fake = fakeContext();
    fake.raw.createOscillator = () => {
      throw new Error("device lost");
    };
    const tone = createAlertTone(() => fake.context);
    tone.arm();
    expect(() => tone.play()).not.toThrow();
    tone.close();
    expect(fake.raw.close).toHaveBeenCalledTimes(1);
    expect(() => tone.play()).not.toThrow();
  });
});
