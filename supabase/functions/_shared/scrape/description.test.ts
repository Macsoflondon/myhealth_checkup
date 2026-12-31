import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  descriptionColumns,
  descriptionFromHtml,
  descriptionFromText,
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
