import { normalizeProviderId } from "@/constants/providers";

/**
 * The colours a provider's page and cards are drawn in. Colours only: a
 * tagline per provider was typed here until 31/12/2026 ("Clinical
 * Excellence", "Your Health Partner") and shown as the provider's own words,
 * with no source for any of them.
 */
export interface ProviderBrand {
  primary: string;
  accent: string;
  primaryLight: string; // light tint for backgrounds
  accentLight: string; // light tint for feature cards
}

/** Keyed by canonical provider id. */
const providerBranding: Record<string, ProviderBrand> = {
  medichecks: {
    primary: "#E0005A",
    accent: "#1C1C3A",
    primaryLight: "#E0005A1A",
    accentLight: "#1C1C3A12",
  },
  "goodbody-clinic": {
    primary: "#009B8D",
    accent: "#1A2B4A",
    primaryLight: "#009B8D1A",
    accentLight: "#1A2B4A12",
  },
  randox: {
    primary: "#2D4BA0",
    accent: "#1a2d6b",
    primaryLight: "#2D4BA01A",
    accentLight: "#1a2d6b12",
  },
  "london-medical-laboratory": {
    primary: "#1565C0",
    accent: "#6A1B9A",
    primaryLight: "#1565C01A",
    accentLight: "#6A1B9A12",
  },
  "lola-health": {
    primary: "#E8604C",
    accent: "#1B4B5A",
    primaryLight: "#E8604C1A",
    accentLight: "#1B4B5A12",
  },
  "sports-blood-tests": {
    primary: "#081129",
    accent: "#22c0d4",
    primaryLight: "#0811291A",
    accentLight: "#22c0d412",
  },
  clinilabs: {
    primary: "#2E7D32",
    accent: "#1565C0",
    primaryLight: "#2E7D321A",
    accentLight: "#1565C012",
  },
  "london-health-company": {
    primary: "#E91E9C",
    accent: "#1A237E",
    primaryLight: "#E91E9C1A",
    accentLight: "#1A237E12",
  },
  "medical-diagnosis": {
    primary: "#2E7D32",
    accent: "#00838F",
    primaryLight: "#2E7D321A",
    accentLight: "#00838F12",
  },
};

/**
 * The colours of a provider, by its id or its name. Null for anything else,
 * such as a category. Ids and names go through the one rule the site has for
 * them, so "london-health-company" and "London Health Company" are the same
 * provider.
 */
export function getBranding(nameOrId: string): ProviderBrand | null {
  const id = normalizeProviderId(nameOrId);
  return Object.hasOwn(providerBranding, id)
    ? (providerBranding[id] ?? null)
    : null;
}
