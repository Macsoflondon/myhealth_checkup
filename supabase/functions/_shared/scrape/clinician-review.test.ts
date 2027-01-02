import { assertEquals } from "jsr:@std/assert@1.0.19";
import { clinicianReview } from "./clinician-review.ts";

// Every sentence below is a provider's own, read from its feed or from a
// stored description on 31/12/2026, unless it says "made up".
const STATED = [
  "£69 including the kit, prepaid return postage, laboratory analysis and a GP report.",
  "Results are emailed within 5 to 7 working days, with a GP report that explains every marker.",
  "The test is from £299, including laboratory analysis and a doctor's report.",
  "There is nothing extra to pay for the doctor's review.",
  "Both options include clinician consultation, results review and after-care if a signal is detected",
  "Most samples are analysed the same day they arrive, and every result is reviewed by a doctor before it is emailed to you.",
  "Every result is reviewed by a UK-registered doctor before it is emailed to you.",
  "You can download your PDF report, with reference ranges and doctor-reviewed comments.",
  "Your report shows your progesterone level alongside laboratory reference ranges, with comments from a doctor.",
  "Your doctor's review accompanies your result with the clinical interpretation.",
  "Includes doctors analysis",
  "Results: within 7 working days of the sample reaching the laboratory, reviewed with you by our consultant oncologist",
  "Results in two to three weeks, reviewed with you by the oncologist afterwards.",
  // Made up: included, and said to cost nothing more.
  "A GP review is included at no extra cost.",
];

const DENIED = [
  "The report is an epigenetic wellness readout and is not intended for the diagnosis of disease, and it does not include a doctor review.",
  "This test does not include a separate doctor review; the wellness suggestions are generated based on your unique microbiome data and are general wellness orientation, not personalised medical advice.",
  // Made up, in the words a provider could use.
  "This kit comes without a GP report.",
  "No doctor's review is given with this test.",
  "A doctor's report is not included.",
  "Results are not reviewed by a doctor.",
  "Results are not reviewed with you by our consultant oncologist.",
];

const NOT_STATED = [
  "",
  "No GP referral is needed.",
  "Book online with no GP referral.",
  "If any result is outside the range, share your report with your GP.",
  "Take the report to your GP, who can refer you for a CT scan.",
  "Do not take biotin supplements for two days before this test, discuss this with your doctor if it is prescribed.",
  "If your results are positive, please note that our doctors cannot offer specific advice regarding the next steps.",
  "A result should always be interpreted alongside your medical history by a clinician.",
  "Our experienced scientific and medical team will give you the most up-to-date information.",
  "Lyme disease can only be diagnosed by a doctor based on your history, symptoms, and an examination.",
  // Made up: her own GP is not the provider's.
  "We recommend that your results are reviewed by your GP.",
  // A review sold on top says nothing about what the test includes (made up).
  "Add an optional GP review for £29.",
  "A doctor's report is available for an extra £20.",
  "GP review +£39",
];

Deno.test("a clinician review is true only where the text states one", () => {
  for (const text of STATED) assertEquals(clinicianReview(text), true, text);
});

Deno.test("it is false only where the text says there is none", () => {
  for (const text of DENIED) assertEquals(clinicianReview(text), false, text);
});

Deno.test("anything else is not stated", () => {
  for (const text of NOT_STATED)
    assertEquals(clinicianReview(text), null, text);
  assertEquals(clinicianReview(null), null);
  assertEquals(clinicianReview(undefined), null);
});

Deno.test(
  "a sentence that denies something else does not deny the review",
  () => {
    // Goodbody's own sentence: "do not" belongs to the drug, not the report.
    assertEquals(
      clinicianReview(
        "We do not supply or advise on any drug, and your GP report will recommend seeing a doctor if results are outside the safe range.",
      ),
      true,
    );
  },
);

Deno.test("a denial of something else beside the review is none", () => {
  assertEquals(
    clinicianReview("There is no appointment and GP report is included."),
    true,
  );
});

Deno.test("a text that states it and denies it says nothing", () => {
  assertEquals(
    clinicianReview(
      "This kit comes without a GP report. Our premium test includes a GP report.",
    ),
    null,
  );
});

Deno.test("a long page is read to its end", () => {
  const page = `${"Vitamin D supports bones. ".repeat(400)}Your results and GP report are emailed to you.`;
  assertEquals(page.length > 10_000, true);
  assertEquals(clinicianReview(page), true);
});
