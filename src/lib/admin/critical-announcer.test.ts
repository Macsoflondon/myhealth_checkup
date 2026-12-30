import { describe, expect, it } from "vitest";
import { unannouncedCritical } from "./critical-announcer";

describe("unannouncedCritical", () => {
  it("announces nothing when two known incidents swap places", () => {
    const announced = new Set(["a", "b"]);
    expect(unannouncedCritical(["a", "b"], announced)).toEqual([]);
    expect(unannouncedCritical(["b", "a"], announced)).toEqual([]);
  });

  it("announces a new incident listed below an older one", () => {
    expect(unannouncedCritical(["a", "c"], new Set(["a"]))).toEqual(["c"]);
  });

  it("announces nothing when the newest incident is closed", () => {
    expect(unannouncedCritical(["b"], new Set(["a", "b"]))).toEqual([]);
  });

  it("announces nothing for an empty list", () => {
    expect(unannouncedCritical([], new Set())).toEqual([]);
  });
});
