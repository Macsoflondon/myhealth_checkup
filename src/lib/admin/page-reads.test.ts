import { describe, expect, it } from "vitest";
import { summarisePageReads, type PageReadRun } from "./page-reads";

const run = (over: Partial<PageReadRun> = {}): PageReadRun => ({
  id: "r",
  provider_id: "medical-diagnosis",
  started_at: "2026-12-29T12:16:00Z",
  finished_at: "2026-12-29T12:18:00Z",
  part: 1,
  page: null,
  batch_index: null,
  offset: null,
  status: "success",
  errors: [],
  pages_read: 30,
  pages_gone: 0,
  pages_unread: 0,
  problem_count: 0,
  ...over,
});

describe("summarisePageReads", () => {
  it("adds up a provider's parts and lists each page it could not read", () => {
    const reads = summarisePageReads([
      run({
        part: 2,
        status: "partial",
        pages_unread: 2,
        problem_count: 2,
        errors: [
          {
            message: "the page answered HTTP 503",
            url: "https://example.com/a",
            test: "TORCH",
          },
          { message: "the page did not answer" },
        ],
      }),
      run(),
      // An older run of part 1 must not be added again.
      run({ started_at: "2026-12-29T06:16:00Z", pages_unread: 9 }),
    ]);
    expect(reads.providers).toEqual([
      {
        providerId: "medical-diagnosis",
        read: 60,
        gone: 0,
        unread: 2,
        problems: 2,
      },
    ]);
    expect(reads.problems[0]).toEqual({
      providerId: "medical-diagnosis",
      message: "the page answered HTTP 503",
      url: "https://example.com/a",
      test: "TORCH",
    });
  });

  it("shows a sync that recorded no pages as not known", () => {
    const [provider] = summarisePageReads([
      run({
        part: null,
        pages_read: null,
        problem_count: null,
        errors: ["no_data"],
      }),
    ]).providers;
    expect(provider).toMatchObject({ read: null, problems: 1 });
    expect(summarisePageReads([])).toEqual({ providers: [], problems: [] });
  });
});
