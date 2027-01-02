// When a saved price alert is due, and the email it sends. No network.
//
// A person watches one test and names a percentage. The alert is due when the
// test's price has come down by that much from where it stood when the alert
// was saved, or at the last alert. provider_price_changes holds every change,
// so a missed or failed run loses nothing: the next one finds the same drop.

import { COMPANY_LINE } from "../_shared/company.ts";

export interface PriceAlert {
  id: string;
  user_id: string;
  test_id: string;
  threshold_percentage: number;
  /** The newest price change an email has told this person about. */
  last_alerted_at: string | null;
  created_at: string;
}

export interface PriceChange {
  id: number;
  provider_test_id: string;
  old_price: number;
  new_price: number;
  changed_at: string;
}

export interface ListedTest {
  id: string;
  test_name: string;
  provider_id: string;
  provider_name: string | null;
  price: number | null;
  /** False: sold out. Null or absent: not known, which counts as on sale. */
  in_stock?: boolean | null;
}

export interface PriceDrop {
  from: number;
  to: number;
  /** The change this drop ends with, exactly as the database wrote it. */
  upTo: string;
}

const time = (value: string) => Date.parse(value);

/**
 * The drop to tell this person about, or null. `changes` are the test's own,
 * oldest first. Changes up to the last alert are never counted again.
 */
export function dueDrop(
  alert: PriceAlert,
  changes: readonly PriceChange[],
  listed: ListedTest | undefined,
): PriceDrop | null {
  const since = time(alert.last_alerted_at ?? alert.created_at);
  // The database keeps microseconds and a Date does not, so the change an
  // email named is left out by its own text as well.
  const unseen = changes.filter(
    (change) =>
      time(change.changed_at) >= since &&
      change.changed_at !== alert.last_alerted_at,
  );
  const first = unseen[0];
  const last = unseen[unseen.length - 1];
  if (!first || !last || !listed) return null;
  // Nobody can buy a sold-out test at its new price. The alert is not marked,
  // so the drop is told once the test is back on sale.
  if (listed.in_stock === false) return null;
  const from = Number(first.old_price);
  const to = Number(listed.price);
  const threshold = Number(alert.threshold_percentage);
  // A price of 0 is a placeholder, never an offer.
  if (!(from > 0) || !(to > 0) || !(threshold > 0) || to >= from) return null;
  // The email states the listed price, so the last change must agree with it.
  if (Number(last.new_price) !== to) return null;
  const target = Math.round(from * (100 - threshold)) / 100;
  return to <= target ? { from, to, upTo: last.changed_at } : null;
}

const pounds = (value: number) =>
  `£${Number.isInteger(value) ? value : value.toFixed(2)}`;

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] ?? c,
  );

export function alertEmail(test: ListedTest, drop: PriceDrop) {
  const line = (value: string) => value.replace(/\s+/g, " ").trim();
  const name = line(test.test_name);
  const provider = line(test.provider_name ?? test.provider_id);
  const link = `https://myhealthcheckup.co.uk/provider/${encodeURIComponent(test.provider_id)}/tests/${encodeURIComponent(test.id)}`;
  const facts = `${provider} now lists ${name} at ${pounds(drop.to)}. It was ${pounds(drop.from)}.`;
  const parts = [
    "Hello,",
    facts,
    "Prices can change again. Check the price on the provider's page before you book.",
  ];
  const why =
    "You asked us to email you when this price came down. To stop these emails, reply and tell us.";
  const company = COMPANY_LINE;
  return {
    subject: `Price change: ${name.slice(0, 150)}`,
    text: [...parts, `See the test: ${link}`, why, company].join("\n\n"),
    html: [
      ...parts.map((part) => `<p>${escapeHtml(part)}</p>`),
      `<p><a href="${link}">See the test</a></p>`,
      `<p>${why}</p>`,
      `<p>${company}</p>`,
    ].join("\n"),
  };
}
