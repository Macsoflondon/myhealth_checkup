import { PROVIDER_NAMES } from "../../constants/provider-names";
import {
  AFFILIATE_PROVIDERS,
  providerForHost,
  type AffiliateProviderConfig,
} from "./affiliate-config";

/**
 * Everything the site says about commission, worked out from the settings the
 * booking links use. Add a provider's referral code (or sub-ID parameter) in
 * affiliate-config.ts and every page, the assistant and llms.txt say so in the
 * same release. Never write a commission statement anywhere else:
 * commission-claims.test.tsx fails for one.
 */
type Providers = Readonly<Record<string, AffiliateProviderConfig>>;

/** Ids of the providers whose links carry a code that can earn commission. */
export function commissionProviderIds(
  providers: Providers = AFFILIATE_PROVIDERS,
): string[] {
  return Object.entries(providers)
    .filter(([, { referral, subIdParam }]) => referral || subIdParam)
    .map(([id]) => id);
}

/** Keep existing security/SEO tokens; paid-link labelling follows the same codes as the wording. */
export function providerLinkRel(
  providerId: string | null | undefined,
  base = "noopener noreferrer",
  providers: Providers = AFFILIATE_PROVIDERS,
): string {
  const tokens = base
    .split(/\s+/)
    .filter((token) => token && token !== "sponsored");
  if (providerId && commissionProviderIds(providers).includes(providerId))
    tokens.push("sponsored");
  return [...new Set(tokens)].join(" ");
}

/** For direct provider URLs; internal redirects must pass the catalogue provider ID instead. */
export function providerUrlRel(
  href: string | null | undefined,
  base = "noopener noreferrer",
): string {
  try {
    const url = new URL(href ?? "");
    const providerId = /^https?:$/.test(url.protocol)
      ? providerForHost(url.hostname)
      : null;
    return providerLinkRel(providerId, base);
  } catch {
    return providerLinkRel(null, base);
  }
}

export interface CommissionCopy {
  /** What is true today, in one sentence. */
  readonly statement: string;
  /** What happens if that changes. */
  readonly future: string;
  /** The statement and what follows from it. */
  readonly summary: string;
  /** The note beside booking links. */
  readonly note: string;
  /** The privacy policy's account of the same facts. */
  readonly privacy: {
    readonly received: string;
    readonly reference: string;
    readonly use: string;
  };
}

export function commissionCopy(
  providers: Providers = AFFILIATE_PROVIDERS,
): CommissionCopy {
  const names = new Intl.ListFormat("en-GB").format(
    commissionProviderIds(providers).map((id) => PROVIDER_NAMES[id] ?? id),
  );

  if (!names) {
    const statement = "No provider pays us commission today.";
    const future =
      "We may agree commission with providers in future. If we do, we will disclose it on the pages with booking links before it applies, and it will not change the order of results.";
    return {
      statement,
      future,
      summary: `${statement} ${future}`,
      note: `${statement} If that changes, we will say so here before it applies, and it will not change the order of results.`,
      privacy: {
        received:
          "We receive no information about you from the providers we list.",
        reference: "The reference is not added to the link.",
        use: "We use this to measure which links are used. No provider pays us commission, so we do not use it to claim any.",
      },
    };
  }

  const statement = `We may earn commission when you book with ${names} through our links.`;
  const future =
    "Commission does not change the price you pay or the order of results. If we agree commission with another provider, we will disclose it on the pages with booking links before it applies.";
  return {
    statement,
    future,
    summary: `${statement} ${future}`,
    note: `${statement} This does not change the price you pay or the order of results.`,
    privacy: {
      received:
        "From a provider's affiliate network, which can tell us that a booking followed a click. That report holds a reference, the provider, the date and the amounts. We store no name or contact details from it.",
      reference: `Links to ${names} carry a code that shows the visit came from us. Where the affiliate network supports it, the random reference is added too, so the network can tell us if a booking followed.`,
      use: "We use this to measure which links are used and to check the commission we are owed. Commission does not change the price you pay or the order of results.",
    },
  };
}

export const COMMISSION = commissionCopy();

/**
 * llms.txt with its commission line brought up to date. The /llms.txt route
 * answers with this, and commission-claims.test.tsx keeps the line in
 * src/discovery/llms.txt the same.
 */
export function withCommissionLine(
  llms: string,
  copy: CommissionCopy = COMMISSION,
): string {
  return llms.replace(
    /^Editorial independence:.*$/m,
    () =>
      `Editorial independence: no pay-to-rank. ${copy.summary} See /affiliate-disclosure. The API links go straight to each provider's own page.`,
  );
}
