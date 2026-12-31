import type { LolaVariant } from "../../../../supabase/functions/_shared/scrape/lola-catalogue";

/**
 * Multi-variant products as read from https://lolahealth.com/products.json on
 * 04/10/2026, keyed by Shopify handle (= provider_test_id). They check
 * the price model against real options.
 */
export const LOLA_VARIANT_SNAPSHOT: Readonly<
  Record<string, { testName: string; variants: readonly LolaVariant[] }>
> = {
  "peak-insights": {
    testName: "Peak Insights 70",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 235 },
      { title: "Book a venous draw at a clinic", price: 235 },
      { title: "Arrange your own Phlebotomist", price: 200 },
    ],
  },
  "vital-check": {
    testName: "Vital Check 56",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 190 },
      { title: "Book a venous draw at a clinic", price: 190 },
      { title: "Arrange your own Phlebotomist", price: 155 },
    ],
  },
  "core-health": {
    testName: "Core Health 45",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 160 },
      { title: "Book a venous draw at a clinic", price: 160 },
      { title: "Arrange your own Phlebotomist", price: 125 },
    ],
  },
  "female-hormones-clarity": {
    testName: "Female Hormones Clarity 31",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 155 },
      { title: "Book a venous draw at a clinic", price: 155 },
      { title: "Arrange your own Phlebotomist", price: 120 },
    ],
  },
  "female-active-boost": {
    testName: "Female Active Boost 39",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 180 },
      { title: "Book a venous draw at a clinic", price: 180 },
      { title: "Arrange your own Phlebotomist", price: 145 },
    ],
  },
  "male-active-boost": {
    testName: "Male Active Boost 36",
    variants: [
      { title: "Phlebotomist for a Home Visit", price: 175 },
      { title: "Book a venous draw at a clinic", price: 175 },
      { title: "Arrange your own Phlebotomist", price: 140 },
    ],
  },
  "male-hormones-clarity": {
    testName: "Male Hormones Clarity 14",
    variants: [
      { title: "Autodraw device (upper arm)", price: 110 },
      { title: "Phlebotomist for a Home Visit", price: 145 },
      { title: "Book a venous draw at a clinic", price: 145 },
    ],
  },
  "cardiovascular-health": {
    testName: "Cardiovascular Health",
    variants: [
      { title: "Autodraw device (upper arm)", price: 83 },
      { title: "Fingerprick", price: 83 },
      { title: "Phlebotomist for a Home Visit", price: 118 },
      { title: "Book a venous draw at a clinic", price: 118 },
    ],
  },
  "liver-kidney-function": {
    testName: "Liver & Kidney Function",
    variants: [
      { title: "Autodraw device (upper arm)", price: 81 },
      { title: "Fingerprick", price: 81 },
      { title: "Phlebotomist for a Home Visit", price: 116 },
      { title: "Book a venous draw at a clinic", price: 116 },
    ],
  },
  "thyroid-hormonal-function": {
    testName: "Thyroid & Hormonal Function",
    variants: [
      { title: "Autodraw device (upper arm)", price: 119 },
      { title: "Fingerprick", price: 119 },
      { title: "Phlebotomist for a Home Visit", price: 154 },
      { title: "Book a venous draw at a clinic", price: 154 },
    ],
  },
  "blood-health": {
    testName: "Blood Health 6",
    variants: [
      { title: "Autodraw device (upper arm)", price: 89 },
      { title: "Fingerprick", price: 89 },
      { title: "Phlebotomist for a Home Visit", price: 124 },
      { title: "Book a venous draw at a clinic", price: 124 },
    ],
  },
  "female-hormones-7": {
    testName: "Female Hormones 7",
    variants: [
      { title: "Autodraw device (upper arm)", price: 95 },
      { title: "Fingerprick", price: 95 },
      { title: "Phlebotomist for a Home Visit", price: 130 },
      { title: "Book a venous draw at a clinic", price: 130 },
    ],
  },
};
