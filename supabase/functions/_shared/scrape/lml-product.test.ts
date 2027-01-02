import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  lmlHandle,
  lmlProductUrls,
  lmlSections,
  readLmlProduct,
} from "./lml-product.ts";

const page = (body: string, record: Record<string, unknown> = {}) =>
  `<script type="application/ld+json">${JSON.stringify({
    "@type": "Product",
    name: "Iron &amp; Ferritin",
    description: "<p>Checks iron \u2013 and ferritin.</p>",
    offers: {
      price: "45.00",
      priceCurrency: "GBP",
      availability: "https://schema.org/InStock",
    },
    ...record,
  }).replace("\u2013", "\\u2013")}</script>${body}`;
const group = (name: string, count: number, markers: string[]) =>
  `<h5 class="modal-title"> ${name} (${count} Biomarkers)</h5>${markers
    .map(
      (marker) =>
        `<h3 class="accordion-header accordion-button"> ${marker} </h3>`,
    )
    .join("")}`;

Deno.test(
  "the product record gives the name, price, stock and description",
  () => {
    const product = readLmlProduct(page("<p>Was £99.00</p>"));
    assertEquals(
      [product?.name, product?.price, product?.inStock, product?.description],
      ["Iron & Ferritin", 45, true, "Checks iron – and ferritin."],
    );
    assertEquals(
      readLmlProduct(
        page("", { offers: { price: "45.00", priceCurrency: "EUR" } }),
      )?.price,
      null,
    );
    assertEquals(
      readLmlProduct(
        page("", {
          offers: { price: "9", availability: "https://schema.org/OutOfStock" },
        }),
      )?.inStock,
      false,
    );
    assertEquals(readLmlProduct("<h1>Error 404</h1>"), null);
  },
);

Deno.test(
  "each option keeps its own extra cost, and a missing one is not sold",
  () => {
    const nurse = "At Home Phlebotomy We come to you. +£80.00 ";
    const clinic = "Onsite Test Visit us. +£35.00 ";
    assertEquals(
      readLmlProduct(page(`Royal Mail We post a kit. +£3.99 ${nurse}${clinic}`))
        ?.routes,
      {
        kit: 3.99,
        clinic: 35,
        nurse: 80,
      },
    );
    assertEquals(readLmlProduct(page(nurse + clinic))?.routes, {
      clinic: 35,
      nurse: 80,
    });
    // An option with no price never borrows the next one's.
    assertEquals(readLmlProduct(page(`Onsite Test Ask us. ${nurse}`))?.routes, {
      nurse: 80,
    });
  },
);

Deno.test(
  "the sample follows the options, saliva is named, and so is a second sample",
  () => {
    const kit = "Royal Mail We post a kit. +£3.99 ";
    const sample = (body: string, description = "A test.") =>
      readLmlProduct(page(body, { description }))?.sample;
    assertEquals(sample("Onsite Test +£35.00"), "Venous");
    assertEquals(sample(`${kit}Onsite Test +£35.00`), "Finger-prick or venous");
    assertEquals(sample(`${kit}just collect a small saliva sample`), "Saliva");
    // The two sexual health tests, in the pages' own words.
    const both = `${kit}Onsite Test +£35.00`;
    assertEquals(
      sample(
        both,
        "This profile for women analyses a blood sample and a self-swab checking for the commonest sexually transmitted infections.",
      ),
      "Finger-prick or venous blood, and a swab",
    );
    assertEquals(
      sample(
        both,
        "This profile for men analyses a blood and urine sample checking for the commonest sexually transmitted infections.",
      ),
      "Finger-prick or venous blood, and urine",
    );
    assertEquals(sample(kit, "You take a swab at home."), null);
  },
);

Deno.test("a page's own result time beats the badge every page carries", () => {
  assertEquals(
    readLmlProduct(page("Next Day Results"))?.turnaround,
    "Next day results",
  );
  assertEquals(
    readLmlProduct(
      page(
        "Next Day Results * Results available 30 days after receipt in laboratory",
      ),
    )?.turnaround,
    "Results in 30 days",
  );
  assertEquals(
    readLmlProduct(page("Results in 7 working days"))?.turnaround,
    "Results in 7 working days",
  );
  assertEquals(readLmlProduct(page(""))?.turnaround, null);
});

Deno.test(
  "markers are listed only when they add up to the number stated",
  () => {
    const read = (body: string) => readLmlProduct(page(body))?.markers;
    assertEquals(
      read(
        `3 health indicators tested ${group("Iron", 2, ["Iron", "Ferritin"])}${group("Liver", 1, ["Albumin"])}`,
      ),
      { list: ["Iron", "Ferritin", "Albumin"], count: 3, reason: "" },
    );
    assertEquals(
      read(
        `4 health indicators tested ${group("Iron", 2, ["Iron", "Ferritin"])}`,
      ),
      {
        list: null,
        count: 4,
        reason: "the page states 4 health indicators but names 2",
      },
    );
    assertEquals(read("1 health indicator tested")?.list, null);
  },
);

Deno.test(
  "shop pages give each product once, with the provider's own capitals",
  () => {
    const html =
      '<a href="/product/PGx">a</a><a href="/product/PGx?x=1">b</a><a href="/product/iron">c</a><a href="/product-category/all">All (2)</a><a href="https://elsewhere.test/product/x">d</a>';
    assertEquals(lmlProductUrls(html), [
      "https://www.londonmedicallaboratory.com/product/PGx",
      "https://www.londonmedicallaboratory.com/product/iron",
    ]);
    assertEquals(
      lmlHandle("https://www.londonmedicallaboratory.com/product/PGx/"),
      "pgx",
    );
    assertEquals(
      lmlHandle("https://www.londonmedicallaboratory.com/faq"),
      null,
    );
    assertEquals(lmlHandle(null), null);
    assertEquals(
      lmlSections(
        '<a class="x" href="/product-category/all">All (2)</a><a class="x" href="/product-category/mens-health"> Men&#039;s Health (14) </a>',
      ),
      [
        {
          key: "mens-health",
          label: "Men's Health",
          url: "https://www.londonmedicallaboratory.com/product-category/mens-health",
        },
      ],
    );
  },
);
