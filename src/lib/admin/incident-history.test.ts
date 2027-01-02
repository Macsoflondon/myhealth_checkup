import { expect, it } from "vitest";
import { playbookActionLabel } from "@/components/admin/soc-playbooks";
import { incidentEventText } from "./incident-history";

const text = (kind: string, detail: unknown) =>
  incidentEventText(kind, detail, playbookActionLabel);

it("says each line of an incident's history in words", () => {
  // The shapes soc-cluster, soc-action and the dashboard store.
  const LINES: [string, unknown, string | null][] = [
    [
      "signal_added",
      { added: 3, new_ids: ["a"], severity: "high" },
      "3 signals added, severity high",
    ],
    [
      "created",
      { entity: "x", source: "csp", signal_count: 1 },
      "Opened with 1 signal",
    ],
    ["assigned", { assignee_id: "00000000-0000-4000-8000-000000000001" }, null],
    ["resolved", { note: "The page was fixed" }, "The page was fixed"],
    ["reopened", { reason: "It is back" }, "It is back"],
    ["note", { note: "Closed by itself", automatic: true }, "Closed by itself"],
    [
      "note",
      {
        note: "Action executed: acknowledge_scraper_alerts_for_entity",
        action: "acknowledge_scraper_alerts_for_entity",
        entity: "randox:x",
        affected: 2,
      },
      "Acknowledge all matching scraper alerts: 2 changed",
    ],
    ["note", { action: "old_action", by: "x", note: "Triage" }, "Triage"],
    ["acknowledged", {}, null],
    ["acknowledged", null, null],
    ["note", [1], null],
  ];
  expect(
    LINES.map(([kind, detail]) => [kind, detail, text(kind, detail)]),
  ).toEqual(LINES);
});
