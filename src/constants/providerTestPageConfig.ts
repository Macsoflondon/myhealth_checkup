import { ownEntry } from "@/lib/own-entry";
import { PROVIDER_LOGO_ASSETS } from "@/constants/providerLogoAssets";
import medichecksLogo from "@/assets/providers/logos/provider-medichecks-new-v3.webp?no-inline";

/**
 * Which providers have a test page, and the name and logo the page shows.
 *
 * Nothing else lives here. Until 31/12/2026 this file also typed, for each
 * provider, a badge, a list of features, an "About" list, a results line and
 * a sentence about every test. They said "Blood Test" on the page of a stool,
 * urine or swab test (45 of the 765 listed tests name another sample), "doctors
 * review all results" where the listing records a review on 7 of 95 tests, and
 * "clinics across the UK" with no source. A test page now says what the test's
 * own listed row holds, what the accreditation record shows
 * (useProviderAccreditations) and the one copy of contact details
 * (src/constants/providerContacts.ts).
 * src/lib/ci/__tests__/no-typed-accreditation.test.ts fails if a typed fact
 * returns.
 */
export interface ProviderConfig {
  id: string;
  name: string;
  logo: string;
}

const providerConfigs: Record<string, ProviderConfig> = {
  medichecks: {
    id: "medichecks",
    name: "Medichecks",
    logo: medichecksLogo,
  },
  "goodbody-clinic": {
    id: "goodbody-clinic",
    name: "Goodbody Clinic",
    logo: PROVIDER_LOGO_ASSETS["goodbody-clinic"].src,
  },
  randox: {
    id: "randox",
    name: "Randox Health",
    logo: PROVIDER_LOGO_ASSETS.randox.src,
  },
  "lola-health": {
    id: "lola-health",
    name: "Lola Health",
    logo: PROVIDER_LOGO_ASSETS["lola-health"].src,
  },
  "london-medical-laboratory": {
    id: "london-medical-laboratory",
    name: "London Medical Laboratory",
    logo: PROVIDER_LOGO_ASSETS["london-medical-laboratory"].src,
  },
  clinilabs: {
    id: "clinilabs",
    name: "Clinilabs",
    logo: PROVIDER_LOGO_ASSETS.clinilabs.src,
  },
  "london-health-company": {
    id: "london-health-company",
    name: "London Health Company",
    logo: PROVIDER_LOGO_ASSETS["london-health-company"].src,
  },
  "medical-diagnosis": {
    id: "medical-diagnosis",
    name: "Medical Diagnosis",
    logo: PROVIDER_LOGO_ASSETS["medical-diagnosis"].src,
  },
  "sports-blood-tests": {
    id: "sports-blood-tests",
    name: "EDGE",
    logo: PROVIDER_LOGO_ASSETS["sports-blood-tests"].src,
  },
};

export const getProviderConfig = (
  providerId: string,
): ProviderConfig | undefined => {
  return ownEntry(providerConfigs, providerId);
};
