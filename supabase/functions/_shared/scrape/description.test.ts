import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  DESCRIPTION_LIMIT,
  descriptionColumns,
  descriptionFromHtml,
  descriptionFromText,
  wholeSentences,
} from "./description.ts";

Deno.test(
  "a description is the provider's words, with every character reference read",
  () => {
    // Medical Diagnosis encodes its og:description twice.
    assertEquals(
      descriptionFromText(
        "Kid&amp;#8217;s Health &amp;#038; Fitness &amp;#47; Sport",
      ),
      "Kid’s Health & Fitness / Sport",
    );
    assertEquals(
      descriptionFromText("Men&#8217;s Health Checks &#038; more &pound;20"),
      "Men’s Health Checks & more £20",
    );
    // Randox writes "&amp;" inside a JSON record.
    assertEquals(descriptionFromText("Iron &amp; ferritin"), "Iron & ferritin");
    // A feed's product body is markup.
    assertEquals(
      descriptionFromHtml(
        "<p>Checks <b>iron</b> &amp;amp; ferritin.</p><script>x()</script>",
      ),
      "Checks iron & ferritin.",
    );
  },
);

Deno.test("an encoded tag stays text and never becomes markup", () => {
  assertEquals(
    descriptionFromText("Levels &amp;lt;5 are low"),
    "Levels &lt;5 are low",
  );
  assertEquals(
    descriptionFromText("Levels &lt;5 are low"),
    "Levels <5 are low",
  );
});

Deno.test("nothing to say is no description, never a blank string", () => {
  for (const nothing of [null, undefined, "", "   ", "\n\t", "&nbsp;"])
    assertEquals(descriptionFromText(nothing), null);
  for (const nothing of [null, undefined, "", "<p> </p>", "<style>p{}</style>"])
    assertEquals(descriptionFromHtml(nothing), null);
});

Deno.test(
  "white space is collapsed, and line breaks kept only when asked",
  () => {
    assertEquals(
      descriptionFromText(" Iron\n\n and   ferritin \t"),
      "Iron and ferritin",
    );
    assertEquals(
      descriptionFromText(" Iron.\n\nFerritin   too. ", { keepLines: true }),
      "Iron.\n\nFerritin too.",
    );
  },
);

Deno.test(
  "the columns hold the words, or are emptied when a page gives none",
  () => {
    assertEquals(descriptionColumns("Words.", "2026-12-31T00:00:00Z"), {
      description_scraped: "Words.",
      description: "Words.",
      description_source: "scraped_verbatim",
      description_generated_at: "2026-12-31T00:00:00Z",
    });
    assertEquals(descriptionColumns(null, "2026-12-31T00:00:00Z"), {
      description_scraped: null,
      description: null,
      description_source: null,
      description_generated_at: null,
    });
  },
);

Deno.test("a text that fits is stored whole", () => {
  assertEquals(wholeSentences("Iron and ferritin", 17), "Iron and ferritin");
  const exact = `${"a".repeat(DESCRIPTION_LIMIT - 1)}.`;
  assertEquals(descriptionFromText(exact), exact);
});

Deno.test(
  "a long text ends at its last whole sentence, never mid sentence",
  () => {
    const text =
      "First sentence. Second one is here! Is the third a question? The fourth is cut";
    assertEquals(
      wholeSentences(text, 70),
      "First sentence. Second one is here! Is the third a question?",
    );
    assertEquals(
      wholeSentences(text, 40),
      "First sentence. Second one is here!",
    );
    assertEquals(wholeSentences(text, 20), "First sentence.");
    // A sentence that ends exactly at the limit is kept.
    assertEquals(wholeSentences(text, 15), "First sentence.");
    // A closing quote or bracket belongs to its sentence.
    assertEquals(
      wholeSentences('She said "take it fasting." Then eat as you like.', 30),
      'She said "take it fasting."',
    );
    assertEquals(
      wholeSentences(
        "Results in two days (working days only). More follows here.",
        45,
      ),
      "Results in two days (working days only).",
    );
  },
);

Deno.test(
  "a full stop inside a number or after an abbreviation ends no sentence",
  () => {
    assertEquals(
      wholeSentences(
        "Levels under 3.5 mmol/L are low. Ask Dr. Smith about it tomorrow.",
        45,
      ),
      "Levels under 3.5 mmol/L are low.",
    );
    assertEquals(
      wholeSentences(
        "It tests iron stores. Some foods, e.g. spinach, affect it a little.",
        45,
      ),
      "It tests iron stores.",
    );
    assertEquals(
      wholeSentences(
        "Read by our team. J. Smith signs each report by hand every day.",
        25,
      ),
      "Read by our team.",
    );
  },
);

Deno.test(
  "a text with no sentence end within the limit ends after a whole word",
  () => {
    assertEquals(
      wholeSentences(
        "Key facts Price £49 Markers 12 Sample finger-prick Results 2 days",
        30,
      ),
      "Key facts Price £49 Markers 12",
    );
    assertEquals(wholeSentences("Price £49 Markers", 9), "Price £49");
    // One word longer than the limit cannot be kept whole.
    assertEquals(wholeSentences("a".repeat(50), 10), "a".repeat(10));
  },
);

Deno.test(
  "a provider's long page is stored up to a sentence end, not to character 4,000",
  () => {
    const sentence =
      "Your results are emailed within five working days of your sample reaching the laboratory. ";
    const body = `<div>${`<p>${sentence}</p>`.repeat(90)}</div>`;
    const stored = descriptionFromHtml(body) ?? "";
    assertEquals(stored.length <= DESCRIPTION_LIMIT, true);
    assertEquals(stored.length > DESCRIPTION_LIMIT - sentence.length, true);
    assertEquals(stored.endsWith("the laboratory."), true);
    // The old cut, for comparison, stopped mid word.
    assertEquals(
      /[.!?]$/.test(sentence.repeat(90).trim().slice(0, DESCRIPTION_LIMIT)),
      false,
    );
    // With line breaks kept, the cut still falls at a sentence end.
    const lines =
      descriptionFromText(`${sentence.trim()}\n`.repeat(90), {
        keepLines: true,
      }) ?? "";
    assertEquals(
      [lines.length <= DESCRIPTION_LIMIT, lines.endsWith("laboratory.")],
      [true, true],
    );
  },
);
