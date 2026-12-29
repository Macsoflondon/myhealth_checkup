import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  emptyResult,
  type ProviderResult,
  runDetails,
  tooManyBroken,
} from "./run-result.ts";

const result = (total: number, counts: Partial<ProviderResult>) => ({
  ...emptyResult(total),
  notReached: 0,
  ...counts,
});

Deno.test("the run of 18 to 29 December is partial and names Lola", () => {
  const details = runDetails(
    {
      medichecks: result(192, { ok: 192 }),
      "lola-health": result(95, { inconclusive: 95 }),
    },
    [],
    false,
  );
  assertEquals(
    [details.status, details.total, details.checked],
    ["partial", 287, 287],
  );
  assertEquals([details.ok, details.inconclusive], [192, 95]);
  assertEquals(
    details.problem,
    "None of the 95 links to Lola Health could be checked.",
  );
});

Deno.test(
  "a link or two without an answer is counted, not a failed provider",
  () => {
    const details = runDetails(
      { randox: result(44, { ok: 41, broken: 1, inconclusive: 2 }) },
      [],
      false,
    );
    assertEquals([details.status, details.problem], ["completed", null]);
    assertEquals([details.broken, details.inconclusive], [1, 2]);
  },
);

Deno.test("the reason is named: slowed down, out of time, or moved", () => {
  const { status, problem } = runDetails(
    {
      clinilabs: result(100, { ok: 60, rateLimited: 40 }),
      "medical-diagnosis": result(151, { ok: 100, notReached: 51 }),
      "sports-blood-tests": result(12, {
        inconclusive: 12,
        note: "12 looked broken at once, so none was marked. The site may have moved",
      }),
    },
    ["Some results could not be saved.", "Some results could not be saved."],
    false,
  );
  assertEquals(status, "partial");
  assertEquals(
    problem,
    "40 of 100 links to Clinilabs could not be checked: the site asked us to slow down. " +
      "51 of 151 links to Medical Diagnosis could not be checked: the time ran out. " +
      "None of the 12 links to EDGE could be checked: 12 looked broken at once, so none was marked. The site may have moved. " +
      "Some results could not be saved.",
  );
});

Deno.test(
  "a run that stopped, checked nothing or found nothing has failed",
  () => {
    assertEquals(
      runDetails({}, ["The list of tests could not be read."], true),
      {
        status: "failed",
        problem: "The list of tests could not be read.",
        total: 0,
        checked: 0,
        ok: 0,
        broken: 0,
        inconclusive: 0,
        rate_limited: 0,
        not_reached: 0,
      },
    );
    assertEquals(
      runDetails({ randox: emptyResult(44) }, [], false).status,
      "failed",
    );
    assertEquals(
      runDetails({}, [], false).problem,
      "No listed test with a link was found.",
    );
  },
);

Deno.test("most of a provider broken at once is not believed", () => {
  assertEquals(tooManyBroken(104, 104), true);
  assertEquals(tooManyBroken(6, 11), true);
  assertEquals(tooManyBroken(5, 10), false);
  assertEquals(tooManyBroken(4, 4), false);
  assertEquals(tooManyBroken(0, 0), false);
});
