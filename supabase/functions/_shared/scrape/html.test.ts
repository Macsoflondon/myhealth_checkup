/**
 * Unit tests for the shared scraper HTML-to-text helpers.
 *
 * Run with:
 *   deno test supabase/functions/_shared/scrape/html.test.ts
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  decodeEntities,
  decodeProviderText,
  htmlToText,
  JSON_LD_SCRIPT,
  NG_STATE_SCRIPT,
  scriptBodies,
  stripTags,
} from "./html.ts";

Deno.test("decodeEntities decodes named, decimal and hex references", () => {
  assertEquals(
    decodeEntities("Tom &amp; Jerry &pound;49 &#8211; &#x2019;s&nbsp;"),
    "Tom & Jerry £49 – ’s ",
  );
});

Deno.test("decodeEntities decodes only once (no double unescaping)", () => {
  assertEquals(decodeEntities("&amp;lt;script&amp;gt;"), "&lt;script&gt;");
  assertEquals(decodeEntities("&amp;amp;"), "&amp;");
});

Deno.test("decodeEntities leaves unknown or invalid references alone", () => {
  assertEquals(
    decodeEntities("&madeup; &#0; &#x110000; AT&T"),
    "&madeup; &#0; &#x110000; AT&T",
  );
});

Deno.test(
  "stripTags removes script and style content, including odd end tags",
  () => {
    assertEquals(htmlToText("a<script>alert(1)</script >b"), "a b");
    assertEquals(htmlToText("a<SCRIPT type='x'>x</script foo>b"), "a b");
    assertEquals(
      htmlToText("a<style>p{}</style>b<noscript>n</noscript>c"),
      "a b c",
    );
  },
);

Deno.test("stripTags handles nested and malformed tags", () => {
  // The leftover is inert text with no "<", so it can never re-form a tag.
  assertEquals(
    htmlToText("<scr<script>ipt>alert(1)</script>ok"),
    "ipt>alert(1) ok",
  );
  assertEquals(htmlToText('<a title="1 > 0">link</a>'), "link");
  assertEquals(htmlToText("x<!-- c -->y<!-- d --!>z"), "x y z");
});

Deno.test("stripTags keeps a bare < that does not start a tag", () => {
  assertEquals(htmlToText("HbA1c <48 mmol/mol"), "HbA1c <48 mmol/mol");
});

Deno.test("decoded entities never become markup", () => {
  assertEquals(htmlToText("&lt;b&gt;bold&lt;/b&gt;"), "<b>bold</b>");
});

Deno.test("preserveNewlines turns block elements into line breaks", () => {
  assertEquals(
    htmlToText("<p>One</p><p>Two<br>Three</p><ul><li>A</li><li>B</li></ul>", {
      preserveNewlines: true,
    }),
    "One\nTwo\nThree\nA\nB",
  );
});

Deno.test("stripTags without decoding keeps entities for the caller", () => {
  assertEquals(stripTags("<b>&amp;</b>").trim(), "&amp;");
});

Deno.test("decodeProviderText reads a provider's twice-encoded words", () => {
  assertEquals(
    decodeProviderText(
      "Vitamins &amp;#038; minerals, liver&amp;#47;kidney, it&amp;#8217;s&nbsp;here",
    ),
    "Vitamins & minerals, liver/kidney, it\u2019s here",
  );
  assertEquals(decodeProviderText("Iron &amp; ferritin"), "Iron & ferritin");
  assertEquals(decodeProviderText("Plain words, 5 & 6"), "Plain words, 5 & 6");
});

Deno.test("decodeProviderText never turns encoded markup into markup", () => {
  assertEquals(
    decodeProviderText("&amp;lt;script&amp;gt; and &amp;#60;b&amp;#62;"),
    "&lt;script&gt; and &#60;b&#62;",
  );
});

const JSON_LD = '<script type="application/ld+json">';

Deno.test("scriptBodies ends a script where a browser does", () => {
  for (const end of [
    "</script>",
    "</script >",
    "</script\t\n bar>",
    "</SCRIPT>",
    "</script/>",
  ])
    assertEquals(
      scriptBodies(`${JSON_LD}{"a":1}${end}<p>x</p>`, JSON_LD_SCRIPT),
      ['{"a":1}'],
      end,
    );
  assertEquals(
    scriptBodies(`${JSON_LD}a</scripty>b</script>`, JSON_LD_SCRIPT),
    ["a</scripty>b"],
  );
});

Deno.test("scriptBodies reads only the scripts asked for, in order", () => {
  const page =
    `<script>one()</script >${JSON_LD}1</script\n>` +
    `<scripted type="application/ld+json">no</scripted>` +
    `<SCRIPT data-note="a > b" type='application/ld+json' class="x">2</SCRIPT>` +
    `<script type=application/ld+json>3</script>` +
    `<script data-type="application/ld+json">no</script>` +
    `<script id="ng-state" type="application/json">{}</script >`;
  assertEquals(scriptBodies(page, JSON_LD_SCRIPT), ["1", "2", "3"]);
  assertEquals(scriptBodies(page, NG_STATE_SCRIPT), ["{}"]);
});

Deno.test("scriptBodies leaves out a script that was cut off", () => {
  assertEquals(scriptBodies("", JSON_LD_SCRIPT), []);
  assertEquals(scriptBodies(`${JSON_LD}{"a":`, JSON_LD_SCRIPT), []);
  assertEquals(scriptBodies("<script", JSON_LD_SCRIPT), []);
});
