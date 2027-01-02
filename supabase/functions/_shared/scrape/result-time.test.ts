import { assertEquals } from "jsr:@std/assert@1.0.19";
import { resultTimeColumns, turnaroundColumns } from "./parseTurnaround.ts";
import {
  resultTimeFromFact,
  resultTimeFromPage,
  statedTime,
  timeWords,
} from "./result-time.ts";

Deno.test("a results fact gives the provider's own time", () => {
  for (const [text, expected, days] of [
    [
      "emailed within 3 to 5 working days with a GP report",
      "Results in 3–5 working days",
      5,
    ],
    [
      "emailed within 15 working days of the samples arriving",
      "Results within 15 working days",
      15,
    ],
    [
      "emailed within up to 10 working days",
      "Results within 10 working days",
      10,
    ],
    [
      "emailed around 15 working days after your sample arrives",
      "Results in about 15 working days",
      15,
    ],
    [
      "typically within about three weeks, explained by a clinician",
      "Results within about 3 weeks",
      21,
    ],
    [
      "within two to three weeks of the sample arriving",
      "Results in 2–3 weeks",
      21,
    ],
    [
      "the same day if it arrives before 11am; otherwise within 1 to 2 working days",
      "Results in 1–2 working days",
      2,
    ],
    [
      "in two stages: first results in about 10 working days, the rest in about 20 working days",
      "Results in 10–20 working days",
      20,
    ],
    ["within 1 working day", "Results within 1 working day", 1],
  ] as const) {
    assertEquals(resultTimeFromFact(text), expected, text);
    assertEquals(turnaroundColumns(expected)?.turnaround_days, days, expected);
  }
});

Deno.test("no stated time gives null, never an estimate", () => {
  for (const text of [
    null,
    "",
    "emailed as a report",
    "within 7 days",
    "Monday to Thursday",
  ])
    assertEquals(resultTimeFromFact(text), null, String(text));
  assertEquals(
    resultTimeFromPage("We post kits every day. Stop biotin for 2 days."),
    null,
  );
});

Deno.test(
  "a whole page gives its first range, then a limit, then a number",
  () => {
    assertEquals(
      resultTimeFromPage(
        "Ready in 7 working days or fewer. Usually within 1–2 working days.",
      ),
      "Results in 1–2 working days",
    );
    assertEquals(
      resultTimeFromPage("Emailed within 7 working days."),
      "Results within 7 working days",
    );
    assertEquals(
      resultTimeFromPage("Allow 4 working days."),
      "Results in 4 working days",
    );
    assertEquals(
      resultTimeFromPage("Same-day results are offered."),
      "Same-day results available",
    );
  },
);

Deno.test("a stated time keeps its number, range and unit", () => {
  for (const [text, words, days] of [
    ["4 h", "4 hours", 1],
    ["5 d", "5 days", 5],
    ["Within 24 hours of arrival", "24 hours", 1],
    ["2 to 3 working days", "2\u20133 working days", 3],
    ["4-6 weeks", "4\u20136 weeks", 42],
    ["10 business days", "10 business days", 10],
  ] as const) {
    const time = statedTime(text);
    const said = time && timeWords(time);
    assertEquals(said, words, text);
    assertEquals(turnaroundColumns(said)?.turnaround_days, days, text);
  }
  for (const text of [null, "", "soon", "5 doses", "3 heart markers", "0 days"])
    assertEquals(statedTime(text), null, String(text));
});

Deno.test("no stated time empties every result time column", () => {
  assertEquals(resultTimeColumns(null), {
    turnaround_days_text: null,
    turnaround_raw: null,
    turnaround_days: null,
    turnaround_hours: null,
    turnaround_unit: "not_stated",
    turnaround_not_stated: true,
  });
  assertEquals(resultTimeColumns("Results soon"), resultTimeColumns(null));
  assertEquals(
    resultTimeColumns("Results in 2 to 3 weeks").turnaround_days,
    21,
  );
});
