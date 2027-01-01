/**
 * How often an AI tool left words of its model out of a reply. Each tool notes
 * it in the metadata of its row in ai_operation_logs: a count, or a yes or no
 * for each rule. The words themselves are never kept.
 */
export const LEFT_OUT_DAYS = 30;

interface AiTool {
  name: string;
  /** job_type of its rows. Null: the tool keeps no log of its replies. */
  job: string | null;
  /** Notes that hold how many texts were replaced. */
  count?: string;
  /** Notes that are true when that rule left something out. */
  flags?: readonly string[];
}

/** To count a tool from the day it starts to log, give its job and its notes. */
export const AI_TOOLS: readonly AiTool[] = [
  {
    name: "Chat assistant",
    job: "site-assistant",
    flags: [
      "left_out_advice",
      "left_out_price",
      "left_out_time",
      "left_out_checker",
      "left_out_other",
      "left_out_tests",
    ],
  },
  { name: "Test finder", job: "ai-human-context", count: "texts_replaced" },
  {
    name: "Hidden gap detector",
    job: "hidden-gap-detector",
    count: "texts_replaced",
  },
  {
    name: "Blood report",
    job: "blood-test-analysis",
    count: "texts_replaced",
  },
];

export interface AiLeftOut {
  name: string;
  /** Null: this tool does not record it, so nothing is known. */
  figures: {
    /** Finished AI replies. */
    replies: number;
    /** Of those, the ones whose row says whether words were left out. */
    recorded: number;
    leftOut: number;
  } | null;
}
