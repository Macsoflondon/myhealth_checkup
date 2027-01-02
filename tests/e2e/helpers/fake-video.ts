import type { Page } from "@playwright/test";

/**
 * Gives every <video> a clock of its own, so the hero's scenes run the same
 * everywhere. Two things keep the real file from playing in CI: it lives on
 * Lovable's asset host, and Playwright's Chromium has no MP4 decoder. The hero
 * reads either as "no file can play" and goes over to its stills, so the
 * browser's message about it is stopped here. HeroMasthead.test.tsx covers
 * what the hero does with that message.
 *
 * With `advance` the video plays in real time. Without it the first scene holds
 * for ever, which keeps the headline still while a test measures it.
 */
export async function fakeVideo(
  page: Page,
  { advance }: { advance: boolean },
): Promise<void> {
  await page.addInitScript((advances: boolean) => {
    interface Clock {
      at: number;
      since: number | null;
    }
    window.addEventListener(
      "error",
      (event) => {
        if (event.target instanceof HTMLSourceElement)
          event.stopImmediatePropagation();
      },
      true,
    );
    const clocks = new WeakMap<HTMLMediaElement, Clock>();
    const clockOf = (video: HTMLMediaElement): Clock => {
      let clock = clocks.get(video);
      if (!clock) {
        clock = { at: 0, since: null };
        clocks.set(video, clock);
      }
      return clock;
    };
    const timeOf = (clock: Clock): number =>
      clock.since === null || !advances
        ? clock.at
        : clock.at + (performance.now() - clock.since) / 1000;

    const proto = HTMLMediaElement.prototype;
    proto.play = function play(this: HTMLMediaElement) {
      const clock = clockOf(this);
      clock.since ??= performance.now();
      return Promise.resolve();
    };
    proto.pause = function pause(this: HTMLMediaElement) {
      const clock = clockOf(this);
      clock.at = timeOf(clock);
      clock.since = null;
    };
    Object.defineProperty(proto, "paused", {
      configurable: true,
      get(this: HTMLMediaElement) {
        return clockOf(this).since === null;
      },
    });
    Object.defineProperty(proto, "ended", {
      configurable: true,
      get: () => false,
    });
    Object.defineProperty(proto, "currentTime", {
      configurable: true,
      get(this: HTMLMediaElement) {
        return timeOf(clockOf(this));
      },
      set(this: HTMLMediaElement, seconds: number) {
        const clock = clockOf(this);
        clock.at = seconds;
        if (clock.since !== null) clock.since = performance.now();
        setTimeout(() => this.dispatchEvent(new Event("seeked")), 0);
      },
    });
  }, advance);
}
