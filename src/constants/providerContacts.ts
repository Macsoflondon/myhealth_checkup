import { normalizeProviderId } from "@/constants/providers";

/**
 * A provider's contact details: the one copy. The provider page and the test
 * page both read it here.
 *
 * Until 31/12/2026 two files each typed their own: the profile table
 * (src/data/compare/detailedProviders.ts, now removed) and the test page
 * settings (src/constants/providerTestPageConfig.ts). They gave different
 * numbers and addresses for three providers. The database record
 * (provider_metadata) holds a website and no phone or email.
 *
 * A value is kept here only where both typed copies gave the same one. A
 * value the two copies disagreed on, or that only one of them held, is not
 * shown anywhere until the owner confirms it against the provider's own
 * contact page. Add a value with the page it came from and the date read.
 */
export interface ProviderContact {
  phone?: string;
  email?: string;
}

const PROVIDER_CONTACTS: Record<string, ProviderContact> = {
  // Both copies: "03450 600 600".
  medichecks: { phone: "03450 600 600" },
  // Both copies, spaced two ways: "0800 254 5130" and "0800 2545 130".
  randox: { phone: "0800 254 5130" },
};

/** The contact details held for a provider. Empty when none is confirmed. */
export function getProviderContact(providerId: string): ProviderContact {
  return PROVIDER_CONTACTS[normalizeProviderId(providerId)] ?? {};
}
