import { AFFILIATE_PROVIDERS } from "./affiliate-config";
import { londonTime } from "./london-day";

/**
 * Parses an affiliate network CSV export into conversion rows.
 * Header names vary by network, so common aliases are accepted.
 * Dates: see parseDate. A time with no zone is UK time.
 */

export type ConversionStatus = "pending" | "confirmed" | "reversed";

export type ConversionRow = {
  click_id: string | null;
  provider_id: string;
  network_reference: string;
  /** Null: the file does not say. The import then keeps the status held. */
  status: ConversionStatus | null;
  order_value_gbp: number | null;
  commission_gbp: number | null;
  converted_at: string;
  /** This reversal was joined to its sale, which stood in the same file. */
  sale_in_file?: true;
};

export type ParseResult = {
  rows: ConversionRow[];
  errors: string[];
  /** Rows joined to another row with the same provider and reference. */
  duplicatesJoined: number;
  /** Columns of the file that nothing is read from, by their own names. */
  unreadColumns: string[];
};

/** Where two columns give one fact, the name that stands first here is read. */
const ALIASES: Record<string, keyof ConversionRow> = {
  click_id: "click_id",
  clickid: "click_id",
  subid: "click_id",
  sub_id: "click_id",
  clickref: "click_id",
  utm_content: "click_id",
  provider_id: "provider_id",
  provider: "provider_id",
  network_reference: "network_reference",
  reference: "network_reference",
  order_id: "network_reference",
  order_reference: "network_reference",
  transaction_id: "network_reference",
  status: "status",
  order_value: "order_value_gbp",
  order_value_gbp: "order_value_gbp",
  sale_amount: "order_value_gbp",
  sale_value: "order_value_gbp",
  commission: "commission_gbp",
  commission_gbp: "commission_gbp",
  commission_amount: "commission_gbp",
  converted_at: "converted_at",
  date: "converted_at",
  transaction_date: "converted_at",
  click_date: "converted_at",
};

/** "Commission (£)", "Commission GBP" and "commission" are one column. */
function aliasOf(header: string): string {
  const name = header
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return Object.hasOwn(ALIASES, name)
    ? name
    : name.replace(/_*(?:£|gbp|[([](?:£|gbp)[)\]])$/, "");
}

/**
 * RFC 4180-style splitter: handles quotes, escaped quotes and CRLF, and the
 * ="00123" that exports write so a spreadsheet keeps an id as text.
 */
export function splitCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') {
      if (field.trim() === "=") field = "";
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) out.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) out.push(row);
  return out;
}

export function normaliseStatus(raw: string): ConversionStatus | null {
  const s = raw.trim().toLowerCase();
  if (["pending", "open", "unconfirmed", "awaiting"].includes(s))
    return "pending";
  if (["confirmed", "approved", "validated", "paid", "accepted"].includes(s))
    return "confirmed";
  if (
    [
      "reversed",
      "declined",
      "rejected",
      "cancelled",
      "canceled",
      "void",
    ].includes(s)
  )
    return "reversed";
  return null;
}

/** Thousands commas or spaces in their places, as in 1,234.50, or none. */
const POUNDS = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d+)?$/;
/** £1.23 to one network and £1,234 to another. */
const TWO_READINGS = /^[1-9]\d{0,2}\.\d{3}$/;

/**
 * An amount in pounds, or null. "12,50" is not one: read without its comma it
 * would be £1,250.
 */
export function parseMoney(raw: string): number | null {
  const parts = /^(-?) ?(?:£|GBP)? ?(-?)([\d., ]*\d)(?: ?(?:£|GBP))?$/i.exec(
    raw.trim().replace(/\s/g, " "),
  );
  if (!parts) return null;
  const [, before, after, digits] = parts;
  if ((before && after) || !POUNDS.test(digits) || TWO_READINGS.test(digits))
    return null;
  const amount = Math.round(Number(digits.replace(/[, ]/g, "")) * 100) / 100;
  return before || after ? -amount : amount;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** A real calendar date and clock time in the UK, as a UTC instant. */
function ukInstant(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
  seconds: number,
): string | null {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hours > 23 ||
    minutes > 59 ||
    seconds > 59
  )
    return null;
  return londonTime(
    `${year}-${pad(month)}-${pad(day)}`,
    hours,
    minutes,
    seconds,
  ).toISOString();
}

/**
 * When a sale happened, from a network's report. Three forms are read, and
 * anything else is refused so the row is reported instead of being stored on
 * a guessed day:
 *  - a UK date, DD/MM/YYYY or DD/MM/YY, with or without a time;
 *  - an ISO date, YYYY-MM-DD, with or without a time;
 *  - an ISO date and time that names its zone (Z or +01:00).
 * A time with no zone is UK time, whatever the admin's own time zone. Text
 * such as "01/07/26" used to go to the browser's own parser, which reads the
 * month first: 7 January, not 1 July.
 */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  const time = String.raw`(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?`;
  const uk = new RegExp(
    String.raw`^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})${time}$`,
  ).exec(s);
  if (uk) {
    const [, d, m, y, hh = "0", mm = "0", ss = "0"] = uk;
    const year = y.length === 2 ? 2000 + Number(y) : Number(y);
    return ukInstant(
      year,
      Number(m),
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
    );
  }
  const iso = new RegExp(String.raw`^(\d{4})-(\d{2})-(\d{2})${time}$`).exec(s);
  if (iso) {
    const [, y, m, d, hh = "0", mm = "0", ss = "0"] = iso;
    return ukInstant(
      Number(y),
      Number(m),
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
    );
  }
  // An instant that names its own zone.
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
      s,
    )
  ) {
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  return null;
}

/** A network can send a reversal as a row of its own, with a negative amount. */
const isNegative = (row: ConversionRow): boolean =>
  (row.order_value_gbp ?? 0) < 0 || (row.commission_gbp ?? 0) < 0;
const isReversal = (row: ConversionRow): boolean =>
  row.status === "reversed" || isNegative(row);

export function parseConversionsCsv(
  text: string,
  defaultProviderId: string | null,
): ParseResult {
  const table = splitCsv(text.replace(/^\uFEFF/, ""));
  const errors: string[] = [];
  const refused = (messages: string[]): ParseResult => ({
    rows: [],
    errors: messages,
    duplicatesJoined: 0,
    unreadColumns: [],
  });
  if (table.length < 2) return refused(["The file has no data rows."]);

  const names = table[0].map(aliasOf);
  const columnOf: Partial<Record<keyof ConversionRow, number>> = {};
  for (const [alias, key] of Object.entries(ALIASES)) {
    const at = names.indexOf(alias);
    if (at >= 0) columnOf[key] ??= at;
  }
  for (const required of ["network_reference", "converted_at"] as const) {
    if (columnOf[required] === undefined)
      errors.push(`Missing a column for ${required.replace("_", " ")}.`);
  }
  if (columnOf.provider_id === undefined && !defaultProviderId)
    errors.push("Choose a provider, or include a provider column.");
  if (errors.length) return refused(errors);

  // Not our columns, but they say what the amounts are. A file can hold one
  // for the sale and one for the commission.
  const currencies = table[0].flatMap((h, at) =>
    /(?:^|[\s_-])currency(?:[\s_-]+code)?$/i.test(h.trim()) ? [at] : [],
  );
  const read = new Set([...Object.values(columnOf), ...currencies]);
  const unreadColumns = table[0]
    .map((h) => h.trim())
    .filter((h, at) => h !== "" && !read.has(at));
  const rows: ConversionRow[] = [];
  table.slice(1).forEach((cells, idx) => {
    const line = idx + 2;
    const get = (k: keyof ConversionRow): string => {
      const at = columnOf[k];
      return at === undefined ? "" : (cells[at] ?? "").trim();
    };
    const reference = get("network_reference");
    const convertedAt = parseDate(get("converted_at"));
    const status = normaliseStatus(get("status"));
    const provider = get("provider_id") || defaultProviderId || "";
    if (!reference) return void errors.push(`Row ${line}: no reference.`);
    // 1.23457E+15: a spreadsheet has cut the id, and others like it are equal.
    if (/^\d(?:\.\d+)?E\+\d+$/i.test(reference))
      return void errors.push(
        `Row ${line}: a spreadsheet shortened the reference to ${reference}. Use the file as the network gave it.`,
      );
    if (!convertedAt)
      return void errors.push(`Row ${line}: date not recognised.`);
    if (get("status") && !status)
      return void errors.push(`Row ${line}: status not recognised.`);
    if (!provider) return void errors.push(`Row ${line}: no provider.`);
    if (!Object.hasOwn(AFFILIATE_PROVIDERS, provider))
      return void errors.push(`Row ${line}: unknown provider "${provider}".`);
    // An amount left out is unknown. One that cannot be read is a problem to
    // name: stored as unknown, it would also wipe the amount a row already has.
    const amount = (
      key: "order_value_gbp" | "commission_gbp",
    ): { value: number | null; unread: boolean } => {
      const raw = get(key);
      const value = parseMoney(raw);
      return { value, unread: raw !== "" && value === null };
    };
    const orderValue = amount("order_value_gbp");
    const commission = amount("commission_gbp");
    if (orderValue.unread)
      return void errors.push(
        `Row ${line}: order value "${get("order_value_gbp")}" is not an amount in pounds.`,
      );
    if (commission.unread)
      return void errors.push(
        `Row ${line}: commission "${get("commission_gbp")}" is not an amount in pounds.`,
      );
    const currency = currencies
      .map((at) => (cells[at] ?? "").trim())
      .find((name) => name && !/^(?:GBP|£)$/i.test(name));
    if (currency)
      return void errors.push(
        `Row ${line}: its amounts are in ${currency}, not pounds.`,
      );
    const click = get("click_id");
    rows.push({
      click_id: click || null,
      provider_id: provider,
      network_reference: reference,
      status,
      order_value_gbp: orderValue.value,
      commission_gbp: commission.value,
      converted_at: convertedAt,
    });
  });
  // One row for each (provider, reference): the newest, or the last in the
  // file of two with one date. A reversal comes after a sale of its date,
  // wherever it stands. What the row leaves out comes from the newest row that
  // gives it, as in import_affiliate_conversions().
  const newestFirst = rows
    .reverse()
    .sort(
      (a, b) =>
        b.converted_at.localeCompare(a.converted_at) ||
        Number(isReversal(b)) - Number(isReversal(a)),
    );
  // An amount taken back never replaces the amount of the sale.
  const amountOf = (kept: number | null, older: number | null) =>
    kept === null || (kept < 0 && older !== null && older >= 0) ? older : kept;
  const byKey = new Map<string, ConversionRow>();
  /** Rows that were joined to a row that is no reversal. */
  const sales = new Set<ConversionRow>();
  for (const row of newestFirst) {
    const key = `${row.provider_id}\u0000${row.network_reference}`;
    const kept = byKey.get(key);
    if (!kept) {
      if (isNegative(row)) row.status = "reversed";
      byKey.set(key, row);
      continue;
    }
    if (!isReversal(row) || !isReversal(kept)) sales.add(kept);
    kept.click_id ??= row.click_id;
    kept.status = isNegative(row) ? "reversed" : (kept.status ?? row.status);
    kept.order_value_gbp = amountOf(kept.order_value_gbp, row.order_value_gbp);
    kept.commission_gbp = amountOf(kept.commission_gbp, row.commission_gbp);
  }
  for (const row of sales)
    if (row.status === "reversed") row.sale_in_file = true;
  const unique = [...byKey.values()].reverse();
  return {
    rows: unique,
    errors,
    duplicatesJoined: rows.length - unique.length,
    unreadColumns,
  };
}
