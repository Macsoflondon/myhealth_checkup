import { getProviderLogo, normalizeProviderId } from "@/constants/providers";
import { PROVIDER_LOGO_ASSETS } from "@/constants/providerLogoAssets";

/**
 * How a provider is named and drawn on a card. Nothing here says what a
 * provider holds: that comes from the database record alone, through
 * useProviderAccreditations().
 */
const PROVIDER_META: Record<
  string,
  {
    displayName: string;
    logo: string;
    color: string;
  }
> = {
  medichecks: {
    displayName: "Medichecks",
    logo: PROVIDER_LOGO_ASSETS.medichecks.src,
    color: "#003087",
  },
  "lola-health": {
    displayName: "Lola Health",
    logo: PROVIDER_LOGO_ASSETS["lola-health"].src,
    color: "#6B4FBB",
  },
  randox: {
    displayName: "Randox Health",
    logo: PROVIDER_LOGO_ASSETS.randox.src,
    color: "#E30613",
  },
  "goodbody-clinic": {
    displayName: "Goodbody Clinic",
    logo: PROVIDER_LOGO_ASSETS["goodbody-clinic"].src,
    color: "#2E7D32",
  },
  "london-medical-laboratory": {
    displayName: "London Medical Laboratory",
    logo: PROVIDER_LOGO_ASSETS["london-medical-laboratory"].src,
    color: "#1565C0",
  },
  clinilabs: {
    displayName: "Clinilabs",
    logo: PROVIDER_LOGO_ASSETS.clinilabs.src,
    color: "#00838F",
  },
  "london-health-company": {
    displayName: "London Health Company",
    logo: PROVIDER_LOGO_ASSETS["london-health-company"].src,
    color: "#4A148C",
  },
  "medical-diagnosis": {
    displayName: "Medical Diagnosis",
    logo: PROVIDER_LOGO_ASSETS["medical-diagnosis"].src,
    color: "#0277BD",
  },
  "sports-blood-tests": {
    displayName: "EDGE",
    logo: PROVIDER_LOGO_ASSETS["sports-blood-tests"].src,
    color: "#081129",
  },
};

export const getProviderMeta = (providerId: string) =>
  PROVIDER_META[normalizeProviderId(providerId)] ?? {
    displayName: providerId,
    logo: getProviderLogo(providerId),
    color: "#081129",
  };
