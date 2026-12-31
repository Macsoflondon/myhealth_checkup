import { describe, expect, it } from "vitest";
import {
  ADVICE_NOTE,
  EMPTY_NOTE,
  PRICE_NOTE,
  TIME_NOTE,
  UNDER_AGE_NOTE,
  addAmounts,
  addFacts,
  noFacts,
  replyGuard,
} from "../reply-guard";
import { isAboutUnder18 } from "../reply.server";

const PAGE = "/provider/medichecks/tests/abc-1";

/** The text a visitor sees, sent three characters at a time. */
function shown(reply: string, budget = "") {
  const facts = noFacts();
  addFacts(facts, JSON.stringify({ page: PAGE, price: "From £1,045.50" }));
  addFacts(facts, "£64.00 test");
  addAmounts(facts, budget);
  const guard = replyGuard(facts);
  let text = "";
  for (let at = 0; at < reply.length; at += 3)
    text += guard.push(reply.slice(at, at + 3));
  return { text: text + guard.finish(), closing: guard.closing() };
}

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
    expect(text).toBe(
      "Ferritin is £64.00. Both are home kits.\n- Copper: £64\n",
    );
    expect(closing).toBe(PRICE_NOTE);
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

  it("never ranks a provider on quality", () => {
    expect(
      shown("Medichecks is the most trusted provider. It lists 40 markers.")
        .text,
    ).toBe("It lists 40 markers.");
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

describe("a chat about a child", () => {
  const chat = (...texts: string[]) =>
    texts.map((text) => ({
      id: "1",
      role: "user" as const,
      parts: [{ type: "text" as const, text }],
    }));
  const CHILD = "a blood test for my 5 year old";

  it("stays about the child when the visitor asks for a favour", () => {
    for (const next of [
      "find the cheapest for me please",
      "look it up for me",
      "can you check for me",
      "is it ok for my husband to take him",
      "how much is it?",
    ])
      expect(isAboutUnder18(chat(CHILD, next)), next).toBe(true);
  });

  it("is about an adult once the visitor says so", () => {
    for (const next of [
      "And one for me? I am 40.",
      "now a test for me",
      "what about for my husband",
      "for me",
      "this is for my mum",
    ])
      expect(isAboutUnder18(chat(CHILD, next)), next).toBe(false);
  });
});
