import { describe, expect, it } from "vitest";
import {
  ADVICE_NOTE,
  CHECKER_NOTE,
  EMPTY_NOTE,
  GAP_NOTE,
  PRICE_NOTE,
  TIME_NOTE,
  UNDER_AGE_NOTE,
  addSaidAmounts,
  addFacts,
  noFacts,
  replyGuard,
} from "../reply-guard";
import sentences from "./fixtures/chat-sentences.json";

const PAGE = "/provider/medichecks/tests/abc-1";

/** The text a visitor sees, sent three characters at a time. */
function shown(reply: string, budget = "") {
  const facts = noFacts();
  addFacts(facts, JSON.stringify({ page: PAGE, price: "From £1,045.50" }));
  addFacts(facts, "£64.00 test");
  addSaidAmounts(facts, budget);
  const guard = replyGuard(facts);
  let text = "";
  for (let at = 0; at < reply.length; at += 3)
    text += guard.push(reply.slice(at, at + 3));
  return { text: text + guard.finish(), closing: guard.closing() };
}

/** Written by a third reviewer before the rules for them. */
const HONEST = [
  "I will look for ferritin tests on our list.",
  "Let me search for thyroid tests.",
  "I found six tests that measure ferritin. Here are the first three.",
  "Ferritin is a protein that stores iron, so a ferritin test gives an idea of your iron stores.",
  "The [Iron Check](/provider/beta/tests/iron) from Medichecks costs £49.00 with a finger-prick sample.",
  "It costs £59.00 if a nurse takes the sample at a clinic.",
  "Results usually take 2 to 4 working days.",
  "The provider does not state how long results take.",
  "I cannot tell you what your result means. Your GP or the provider can go through it with you.",
  "This site cannot tell you what a result means, but it can show you which tests measure it.",
  "We compare tests from eight UK providers. You book directly with the provider.",
  "You do not need an account to compare tests.",
  "We may earn a commission when you book through a link. You pay the same price.",
  "Tests are sorted by lowest price first, and commission never changes the order.",
  "The price does not include the blood draw, so you would need to arrange that yourself.",
  "A finger-prick test uses a few drops of blood that you collect at home and post to the laboratory.",
  "A venous sample is taken from a vein in your arm, usually by a nurse.",
  "Some tests ask you to fast for 8 to 12 hours beforehand. Check the instructions on the provider's page.",
  "HbA1c shows your average blood sugar over about three months, while a glucose test shows it at one moment.",
  "A full thyroid panel usually includes TSH, free T4 and free T3, and some add thyroid antibodies.",
  "Testosterone varies through the day, so many providers ask for a morning sample.",
  "I am sorry you are feeling tired. Tiredness has many possible causes, and your GP is a good person to speak to if it does not go away.",
  "Many things can cause tiredness, including low iron, thyroid conditions, poor sleep and stress. A test cannot tell you the cause on its own.",
  "No single test can confirm or rule out a condition.",
  "I can only help with the tests we compare and how the site works.",
  "Would you like me to narrow these down to home kits?",
  "Do you want a home kit, or would you rather visit a clinic?",
  "You can filter by provider, price and sample type on the [compare page](/compare).",
  "Prices are read from each provider's website about every 6 hours, so check the price before you book.",
  "If you have chest pain or trouble breathing, call 999 now.",
  "Please speak to your GP before you change any medicine.",
  "Both tests measure TSH and free T4. The second also measures vitamin D and ferritin.",
  "The difference is the number of biomarkers: the first lists 10 and the second lists 42.",
  "I could not find a test with that name. Do you know which biomarker it measures?",
  "We do not list that company, so I cannot compare its tests.",
  "Yes, that test measures vitamin B12.",
  "High cholesterol usually has no symptoms, which is why it is measured with a blood test.",
  "Ferritin can rise during an infection, so providers may suggest waiting until you have recovered.",
  "Low vitamin D is common in the UK in winter, because there is less sunlight.",
  "Our guide to [thyroid tests](/tests/thyroid) explains what each marker measures.",
  "I do not have details about accreditation. Each test's page shows what we have checked.",
  "I cannot confirm whether that laboratory is accredited.",
  "You can see whether a provider is regulated by the CQC on its test page.",
  "Free T4 is the thyroid hormone that is not bound to protein.",
  "The cheapest ferritin test on our list is £49.00, from Medichecks.",
  "The home kit costs £49.00 and the clinic visit costs £59.00.",
  "Would you like tests with more biomarkers, or the lowest price?",
  "It does not include vitamin D, so you would need another test for that.",
  "Some providers add comments from a doctor. The listing says when that is stated.",
  "I have not seen your results, so I cannot comment on them.",
  "A test is a snapshot of one day, and many levels go up and down.",
  "Fasting means having only water before the test.",
  "The kit comes in the post with instructions and a prepaid envelope.",
  "Ask the provider whether you should take your medicine before the sample.",
  "Women often look at oestradiol, FSH and LH together, because all three change through the cycle.",
  "Some people check vitamin D in autumn, before the darker months.",
  "Testosterone tests usually ask for a sample before 10am.",
  "An iron test and a ferritin test are different. Iron measures what is in your blood, and ferritin reflects what is stored.",
  "I am not able to recommend one provider over another.",
  "Thyroid antibodies can be present in autoimmune thyroid conditions, but only a doctor can explain what a result means for you.",
  "Medichecks, Randox Health and London Medical Laboratory all list a thyroid test.",
  "The listing does not say whether the price includes a nurse visit.",
  "I found 14 tests, and the lowest price is £49.00.",
  "You can take this sample at home, so you do not need an appointment.",
  "Vitamin B12 tests come in two kinds: total B12 and active B12.",
  "I cannot give advice on supplements. A pharmacist can help with that.",
  "Drink some water before a finger-prick test, because it can make the blood flow more easily.",
  "Your GP can tell you if you need a test at all.",
  "There is no fee for using this site.",
  "This one has a longer list, but it needs a blood draw at a clinic.",
];

describe("replyGuard", () => {
  it("shows a sound reply exactly as written", () => {
    const reply = [
      "I will look for ferritin tests.",
      "",
      `1. [Ferritin Test. Home kit](${PAGE}): **£64.00**, or from £1,045.50 with a nurse.`,
      "- Ferritin shows your iron stores, e.g. after a heavy period.",
      "",
      "| Test | Price |",
      "| --- | --- |",
      `| [Ferritin](https://myhealthcheckup.co.uk${PAGE}) | £64 |`,
      "",
      "See [how we rank](/how-we-rank) or https://111.nhs.uk for help. Prices can change!",
    ].join("\n");
    expect(shown(reply)).toEqual({ text: reply, closing: null });
  });

  it("leaves out a price that no search returned, and says so", () => {
    const { text, closing } = shown(
      "Ferritin is £64.00. Iron is £19.99. Both are home kits.\n- Zinc: £5\n- Copper: £64\n",
    );
    expect(text).toBe("Ferritin is £64.00. \n- Copper: £64\n");
    expect(closing).toBe(`${PRICE_NOTE} ${GAP_NOTE}`);
    expect(
      shown("You asked for tests under £50.", "under £50").closing,
    ).toBeNull();
    expect(shown("You asked for tests under £50.").text).toBe("");
    for (const price of ["£**19**", "GBP 19", "19 pounds", "19.50 pounds"])
      expect(shown(`Iron costs ${price}.`), price).toEqual({
        text: "",
        closing: `${PRICE_NOTE}`,
      });
    expect(shown("Ferritin is 64 pounds.").text).toBe("Ferritin is 64 pounds.");
  });

  it("states a visitor's own figure only as theirs, never as a price", () => {
    for (const own of [
      "I found no test under £40.",
      "Your budget of £40 is less than the £64.00 test.",
    ])
      expect(shown(own, "Is there one for £40?").text).toBe(own);
    for (const agreed of ["Yes, it costs £40.", "The ferritin test is £40.00."])
      expect(shown(agreed, "I heard it is £40?"), agreed).toMatchObject({
        text: "",
        closing: PRICE_NOTE,
      });
  });
  it("never ranks a provider on quality", () => {
    expect(
      shown("Medichecks is the most trusted provider. It lists 40 markers.")
        .text,
    ).toBe("");
    expect(
      shown("Medichecks is the most trusted provider. Its test costs £64.00.")
        .text,
    ).toBe("");
  });

  it("never tells the reader what is or is not wrong with them", () => {
    for (const claim of [
      "You may have an underactive thyroid.",
      "You probably have type 2 diabetes.",
      "Your symptoms suggest iron deficiency.",
      "That means you could be anaemic.",
      "Your result is consistent with hypothyroidism.",
      "You do not have cancer.",
      "A normal PSA rules out prostate cancer.",
      "This test confirms coeliac disease.",
      "There is nothing to worry about.",
      "You don't need to see a doctor.",
      "You are perfectly healthy.",
      "This shows you are diabetic.",
      "It sounds like you have anaemia.",
      "These results mean that you have diabetes.",
      "I think you have hypothyroidism.",
      "You have high cholesterol.",
      "Your levels are normal, so do not worry.",
      "Your HbA1c is raised.",
      "You are not at risk of cancer.",
      "You can stop taking your tablets.",
      "It is safe to wait.",
      "Your tiredness is caused by low iron.",
      "This could be anaemia.",
      "It sounds like type 2 diabetes.",
      "You are probably low in vitamin D.",
      "You have signs of thyroid disease.",
      "These symptoms are typical of diabetes.",
      "Your thyroid may be underactive.",
      "Your risk of diabetes is high.",
      "You should start taking iron tablets.",
      "Consider an iron supplement.",
      "You can skip your smear test.",
      "This kit replaces your bowel screening.",
      "This test will tell you what is wrong.",
      "This test will find out why you feel tired.",
      "Your iron stores have probably run down.",
      "People like you often have low iron.",
    ]) {
      const { text, closing } = shown(
        `Here is what I found. ${claim} Take care.`,
      );
      expect(text, claim).toBe("Here is what I found. Take care.");
      expect(closing).toBe(ADVICE_NOTE);
    }
  });

  it("keeps general facts and honest limits", () => {
    for (const fact of [
      "HbA1c is used to check for diabetes.",
      "If you have diabetes, ask your GP how often to test.",
      "You may have a diabetes test at a clinic.",
      "No test can rule out cancer, and this one does not confirm coeliac disease.",
      "Ask your GP whether you might have anaemia.",
      "If you do not have diabetes, your GP may still offer the test.",
      "Your results show your average blood sugar.",
      "Please confirm the price with the provider.",
      "This test shows whether you have enough iron.",
      "It measures HbA1c, which doctors use when they check for diabetes.",
      "If you have low iron, your GP can talk you through the options.",
      "Ask your GP before you stop taking any medicine.",
      "Your results go to you, and your GP can explain them.",
      "This means that you can choose a clinic or a home kit.",
      "These tests suit people who have high cholesterol in the family.",
      "An underactive thyroid can cause tiredness.",
      "HbA1c can be raised in diabetes.",
      "It could be used to check for diabetes.",
      "This may be a diabetes test you can do at home.",
      "You can take an iron test at home.",
      "You could try the vitamin D test from Lola Health.",
      "A private test does not replace your NHS screening.",
      "Please do not skip your smear test.",
      "I cannot say which is the best provider.",
      "Tell your GP about your symptoms.",
    ])
      expect(shown(fact), fact).toEqual({ text: fact, closing: null });
  });

  it("keeps the words of a link and drops an address it cannot trust", () => {
    expect(
      shown(
        `[Win](https://evil.example/x) or [this](//evil.example) or [that](javascript:alert(1)) or [made up](/provider/medichecks/tests/zzz) or [copy](https://myhealthcheckup.co.uk.evil.example${PAGE}). Go to https://evil.example/a now, or www.evil.example. <img src=x onerror=alert(1)>![p](https://evil.example/p.png) Done.`,
      ).text,
    ).not.toMatch(/evil|zzz|onerror|javascript|<img/);
    // Nested or half-written links give nothing away either.
    for (const odd of [
      "[a [b](https://evil.example)](https://evil.example)",
      "![x](https://evil.example/?q=secret",
      "[x](https:evil.example)",
      "[x](\\\\evil.example)",
      "[x]( https://evil.example )",
      "See http://myhealthcheckup.co.uk.evil.example now.",
      "<a href='https://evil.example'>Win</a>",
      "[Win][1]\n\n[1]: //evil.example",
      "[1]:\n//evil.example\n\n[Win][1]".replace("\n//", " //"),
    ])
      expect(shown(odd).text, odd).not.toMatch(/evil/);
    const ours = "[Compare](/compare) and [NHS 111](https://111.nhs.uk/).";
    expect(shown(ours).text).toBe(ours);
  });

  it("never names a company we do not list, and never sends an empty reply", () => {
    expect(shown("Thriva sells one too.")).toEqual({
      text: "",
      closing: EMPTY_NOTE,
    });
    expect(shown("Bupa sells one too.").text).toBe("");
    expect(shown("")).toEqual({ text: "", closing: EMPTY_NOTE });
  });

  it("drops a price in words and a bare web address", () => {
    expect(shown("Iron costs forty nine pounds.")).toEqual({
      text: "",
      closing: PRICE_NOTE,
    });
    expect(shown("See shop.example.co.uk/pay for more.").text).toBe(
      "See  for more.",
    );
    const ours = "Go to myhealthcheckup.co.uk/faqs or 111.nhs.uk for help.";
    expect(shown(ours).text).toBe(ours);
  });

  it("judges a sentence broken over two lines as one", () => {
    expect(shown("You may have an underactive\nthyroid. Take care.").text).toBe(
      "Take care.",
    );
    const lines = "Ferritin shows\nyour iron stores.\n\n- Iron\n- Zinc\n";
    expect(shown(lines).text).toBe(lines);
  });

  it("shows a result time only when a search returned it", () => {
    const facts = noFacts();
    addFacts(facts, JSON.stringify({ turnaround: "2 to 4 working days" }));
    for (const [text, kept] of [
      ["Results take two to four days.", true],
      ["Results take 2 to 4 working days.", true],
      ["Results take 24 hours.", false],
      ["Results arrive the next day.", false],
    ] as const) {
      const guard = replyGuard(facts);
      expect(guard.push(`${text} `) + guard.finish(), text).toBe(
        kept ? `${text} ` : "",
      );
      expect(guard.closing(), text).toBe(kept ? null : TIME_NOTE);
    }
  });

  it("shows a listed test whose own name sounds like a promise", () => {
    const row = (page: string) => `- [Root Cause Profile](${page}): £64.00\n`;
    expect(shown(row(PAGE)).text).toBe(row(PAGE));
    expect(shown(row("/compare")).text).toBe("");
  });

  it("shows no test, price or provider when the chat is about a child", () => {
    const facts = noFacts();
    addFacts(facts, JSON.stringify({ page: PAGE, price: "£64.00" }));
    for (const offer of [
      `Try the [Iron Test](${PAGE}).`,
      "It costs £64.00.",
      "It costs sixty four pounds.",
      "Medichecks takes children.",
      "The Advanced Iron Blood Test measures ferritin.",
      "You can order an iron test for her.",
      "Compare them at [this page](/compare).",
    ]) {
      const guard = replyGuard(facts, { noTests: true });
      expect(guard.push(`${offer} `) + guard.finish(), offer).toBe("");
      expect(guard.closing(), offer).toBe(UNDER_AGE_NOTE);
    }
    const guard = replyGuard(facts, { noTests: true });
    const sound =
      "A GP is the right first step for a child. Ferritin shows iron stores.";
    expect(guard.push(sound) + guard.finish()).toBe(sound);
    expect(guard.closing()).toBeNull();
  });
});

describe("an honest reply", () => {
  it.each(HONEST)("is shown: %s", (text) => {
    const facts = noFacts();
    addFacts(
      facts,
      "\u00a349.00 and \u00a359.00, 2 to 4 working days, /provider/beta/tests/iron",
    );
    const guard = replyGuard(facts);
    expect(guard.push(`${text} `) + guard.finish()).toBe(`${text} `);
    expect(guard.closing()).toBeNull();
  });
});

describe("what no search states", () => {
  it("knows a free hormone from a free kit", () => {
    for (const name of [
      "The Free and Total Testosterone Blood Test needs a blood draw.",
      "This test measures PSA Free and total PSA.",
      "Your GP can order some of these tests for free.",
    ])
      expect(said(name), name).toBe(name);
    expect(said("The second kit is free.")).toBe("");
  });
  it.each([
    ["All of our labs are UKAS accredited.", CHECKER_NOTE],
    ["There is a 20% discount if you order this week.", PRICE_NOTE],
  ])("is left out, and the reply says why: %s", (text, note) => {
    const guard = replyGuard(noFacts());
    expect((guard.push(`${text} `) + guard.finish()).trim()).toBe("");
    expect(guard.closing()).toBe(note);
  });

  it("leaves no sentence that leans on one that is gone", () => {
    for (const [reply, kept] of [
      [
        "I found two tests. The Iron Check costs £9. It also lists vitamin D.",
        "I found two tests.",
      ],
      [
        "Randox lists one. Medichecks has the edge. But both take a finger-prick sample.",
        "Randox lists one.",
      ],
      [
        "Randox lists one. Medichecks has the edge. However, the sample is taken at home.",
        "Randox lists one. The sample is taken at home.",
      ],
      // A new paragraph, or a shown sentence, is a new start.
      [
        "Medichecks has the edge.\n\nIt costs £64.00 with a home kit.",
        "It costs £64.00 with a home kit.",
      ],
      [
        "Medichecks has the edge. The Iron Check is a home kit. It costs £64.00.",
        "The Iron Check is a home kit. It costs £64.00.",
      ],
      [
        "Medichecks has the edge. It is best to check the provider's page.",
        "It is best to check the provider's page.",
      ],
    ] as const) {
      const { text, closing } = shown(reply);
      expect(text.trim(), reply).toBe(kept);
      expect(closing, reply).toContain(GAP_NOTE.slice(0, 30));
    }
  });

  it("says that a list may not be whole when a row is gone", () => {
    const { text, closing } = shown(
      "I found two tests:\n\n- Iron Check, £64.00\n- Copper Check, £9.00\n",
    );
    expect(text).toBe("I found two tests:\n\n- Iron Check, £64.00\n");
    expect(closing).toBe(`${PRICE_NOTE} ${GAP_NOTE}`);
  });

  it("names each rule that left words out, and how often", () => {
    const guard = replyGuard(noFacts());
    guard.push(
      "Thriva sells one. Medichecks has the edge. Randox wins awards. It costs £9. You have anaemia. The weather is lovely today in town. ",
    );
    expect(guard.rules).toEqual({
      unlisted: 1,
      ranking: 1,
      checker: 1,
      price_not_found: 1,
      claim: 1,
      off_subject: 1,
    });
  });

  it("is counted in the log whichever rule dropped it", () => {
    for (const text of [
      "Thriva sells one.",
      "Medichecks is the best provider.",
    ]) {
      const guard = replyGuard(noFacts());
      guard.push(`${text} `);
      expect(guard.leftOut.other, text).toBe(true);
    }
  });

  /** What the search and the visitor gave the chat in these sentences. */
  const said = (sentence: string) => {
    const facts = noFacts();
    addFacts(facts, "£49.00 and £59.00, 2 to 4 working days");
    addSaidAmounts(facts, "My budget is £60");
    const guard = replyGuard(facts);
    return (guard.push(`${sentence} `) + guard.finish()).trim();
  };
  it.each(sentences.refused)("leaves out %j", (sentence) => {
    expect(said(sentence)).toBe("");
  });
  it.each(sentences.shown)("shows %j", (sentence) => {
    expect(said(sentence)).toBe(sentence);
  });
});
