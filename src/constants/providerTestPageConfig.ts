import { PROVIDER_LOGO_ASSETS } from "@/constants/providerLogoAssets";
import medichecksLogo from "@/assets/providers/logos/provider-medichecks-new-v3.webp?no-inline";
// Provider-specific configuration for test detail pages
// This file contains all the unique content for each provider
//
// It says nothing about accreditation or regulation: the test page reads
// that from the database record (useProviderAccreditations). It holds no
// contact details either: those live in src/constants/providerContacts.ts.
// src/lib/ci/__tests__/no-typed-accreditation.test.ts fails if either returns.

interface ProviderFeature {
  title: string;
  description: string;
}

interface ProviderWhyChoose {
  title: string;
  items: Array<{
    bold: string;
    text: string;
  }>;
}

interface ProviderQuickInfo {
  resultsDelivery: string;
}

export interface ProviderConfig {
  id: string;
  name: string;
  logo: string;
  badgeText: string;
  features: ProviderFeature[];
  whyChoose: ProviderWhyChoose;
  quickInfo: ProviderQuickInfo;
  ctaText: string;
  ctaButtonText: string;
  aboutText: string;
  canonicalBase: string;
}

const providerConfigs: Record<string, ProviderConfig> = {
  medichecks: {
    id: "medichecks",
    name: "Medichecks",
    logo: medichecksLogo,
    badgeText: "Medichecks Blood Test",
    features: [
      {
        title: "Doctor's report",
        description:
          "Medichecks states a doctor reviews results and writes a report",
      },
      {
        title: "Free delivery",
        description: "Medichecks lists free delivery of home kits",
      },
    ],
    whyChoose: {
      title: "About Medichecks",
      items: [
        {
          bold: "Established:",
          text: "Medichecks has sold blood tests since 2001",
        },
        {
          bold: "Doctor's report:",
          text: "Medichecks states a doctor reviews results and writes a report",
        },
        {
          bold: "Results portal:",
          text: "View current and earlier results in the Medichecks online dashboard",
        },
        {
          bold: "Collection:",
          text: "A home kit, a partner clinic, a nurse at your home or a blood draw you arrange, depending on the test",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Medichecks online dashboard with doctor's report",
    },
    ctaText:
      "Book your test on the Medichecks website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel, with results in the Medichecks online dashboard.",
    canonicalBase: "https://myhealthcheckup.co.uk/medichecks",
  },

  "goodbody-clinic": {
    id: "goodbody-clinic",
    name: "Goodbody Clinic",
    logo: PROVIDER_LOGO_ASSETS["goodbody-clinic"].src,
    badgeText: "Goodbody Clinic Blood Test",
    features: [
      {
        title: "Sample collection",
        description:
          "A home kit, a pharmacy clinic or a nurse at your home, depending on the test",
      },
      {
        title: "Walk-in available",
        description: "Pre-booked or walk-in appointments",
      },
    ],
    whyChoose: {
      title: "About Goodbody Clinic",
      items: [
        {
          bold: "Locations:",
          text: "Pharmacy clinics across the UK, pre-booked or walk-in",
        },
        {
          bold: "Collection:",
          text: "A home kit, a pharmacy clinic or a nurse at your home, depending on the test",
        },
        {
          bold: "Results:",
          text: "An online portal, with clinical interpretation",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Online portal with detailed report",
    },
    ctaText:
      "Book your test on the Goodbody Clinic website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText: "health test panel.",
    canonicalBase: "https://myhealthcheckup.co.uk/goodbody",
  },

  randox: {
    id: "randox",
    name: "Randox Health",
    logo: PROVIDER_LOGO_ASSETS.randox.src,
    badgeText: "Randox Health Test",
    // Neutral, attributed copy (23/12/2026): the earlier "state-of-the-art",
    // "cutting-edge" and "world-leading" lines had no named source.
    features: [
      {
        title: "Clinic visits",
        description: "Venous blood draws at Randox Health clinics",
      },
      {
        title: "Randox laboratories",
        description: "Randox analyses samples in its own laboratories",
      },
      {
        title: "Results consultation",
        description: "Randox states a healthcare professional reviews results",
      },
      {
        title: "Home kits",
        description: "Home finger-prick kits for some tests",
      },
    ],
    whyChoose: {
      title: "About Randox Health",
      items: [
        {
          bold: "Clinics:",
          text: "Venous blood draws at Randox Health clinics",
        },
        {
          bold: "Laboratory:",
          text: "Randox analyses samples in its own laboratories",
        },
        {
          bold: "Results:",
          text: "An online portal, with a consultation",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Online portal with consultation",
    },
    ctaText:
      "Book your test on the Randox Health website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel analysed in Randox laboratories, with results in an online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/randox",
  },

  "lola-health": {
    id: "lola-health",
    name: "Lola Health",
    logo: PROVIDER_LOGO_ASSETS["lola-health"].src,
    badgeText: "Lola Health Blood Test",
    features: [
      {
        title: "Sample collection",
        description:
          "A partner clinic, a phlebotomist at your home, a finger-prick kit or your own blood draw, depending on the test",
      },
      {
        title: "Doctor reviewed",
        description: "Lola Health states doctors review all results",
      },
      {
        title: "Mobile app results",
        description: "Results arrive in the Lola Health app",
      },
    ],
    whyChoose: {
      title: "About Lola Health",
      items: [
        {
          bold: "Collection:",
          text: "A partner clinic, a phlebotomist at your home, a finger-prick kit or your own blood draw, depending on the test",
        },
        {
          bold: "Doctor review:",
          text: "Lola Health states doctors review all results",
        },
        {
          bold: "Results:",
          text: "View current and earlier results in the Lola Health app",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Lola Health app with doctor insights",
    },
    ctaText:
      "Book your test on the Lola Health website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText: "blood test panel.",
    canonicalBase: "https://myhealthcheckup.co.uk/lola-health",
  },

  "london-medical-laboratory": {
    id: "london-medical-laboratory",
    name: "London Medical Laboratory",
    logo: PROVIDER_LOGO_ASSETS["london-medical-laboratory"].src,
    badgeText: "London Medical Laboratory Test",
    features: [
      {
        title: "Central London location",
        description: "A clinic on Harley Street",
      },
      {
        title: "Doctor review",
        description: "Specialist doctor review available",
      },
    ],
    whyChoose: {
      title: "About London Medical Laboratory",
      items: [
        {
          bold: "Clinic:",
          text: "Harley Street, central London",
        },
        {
          bold: "Doctor review:",
          text: "An optional specialist doctor consultation on results",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Online portal or email delivery",
    },
    ctaText:
      "Book your test on the London Medical Laboratory website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText: "blood test panel, with optional specialist doctor review.",
    canonicalBase: "https://myhealthcheckup.co.uk/london-medical-laboratory",
  },

  clinilabs: {
    id: "clinilabs",
    name: "Clinilabs",
    logo: PROVIDER_LOGO_ASSETS.clinilabs.src,
    badgeText: "Clinilabs Blood Test",
    features: [
      {
        title: "Nationwide coverage",
        description: "Clinic locations available across the UK",
      },
      {
        title: "Test range",
        description:
          "Blood tests for general health, hormones, vitamins and more",
      },
    ],
    whyChoose: {
      title: "About Clinilabs",
      items: [
        {
          bold: "Tests:",
          text: "General health, hormones, vitamins and more",
        },
        {
          bold: "Clinics:",
          text: "Partner clinics across the UK",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Secure online portal",
    },
    ctaText:
      "Book your test on the Clinilabs website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText: "blood test panel, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/clinilabs",
  },

  "london-health-company": {
    id: "london-health-company",
    name: "London Health Company",
    logo: PROVIDER_LOGO_ASSETS["london-health-company"].src,
    badgeText: "London Health Company Blood Test",
    features: [
      {
        title: "Home finger-prick kits",
        description: "Collect your blood sample at home and post it to the lab",
      },
      {
        title: "Kit included",
        description: "The price of each test includes its home kit",
      },
      {
        title: "Test range",
        description: "Blood tests and health checks",
      },
    ],
    whyChoose: {
      title: "About London Health Company",
      items: [
        {
          bold: "Collection:",
          text: "A finger-prick kit you use at home and post to the lab",
        },
        {
          bold: "Tests:",
          text: "Blood tests and health screening panels",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Online portal delivery",
    },
    ctaText:
      "Book your test on the London Health Company website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel you take at home with a finger-prick kit, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/london-health-company",
  },

  "medical-diagnosis": {
    id: "medical-diagnosis",
    name: "Medical Diagnosis",
    logo: PROVIDER_LOGO_ASSETS["medical-diagnosis"].src,
    badgeText: "Medical Diagnosis Blood Test",
    features: [
      {
        title: "Clinic-based testing",
        description: "Venous blood draws at Medical Diagnosis clinics",
      },
      {
        title: "Test range",
        description: "Diagnostic blood tests and health panels",
      },
    ],
    whyChoose: {
      title: "About Medical Diagnosis",
      items: [
        {
          bold: "Tests:",
          text: "Diagnostic blood tests and health panels",
        },
        {
          bold: "Collection:",
          text: "Venous blood draws at Medical Diagnosis clinics",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Secure online portal",
    },
    ctaText:
      "Book your test on the Medical Diagnosis website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "laboratory test panel from Medical Diagnosis, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/medical-diagnosis",
  },

  // Service details from sportsbloodtests.co.uk (checked 07/11/2026).
  "sports-blood-tests": {
    id: "sports-blood-tests",
    name: "EDGE",
    logo: PROVIDER_LOGO_ASSETS["sports-blood-tests"].src,
    badgeText: "EDGE blood test",
    features: [
      {
        title: "Sport-specific panels",
        description:
          "Panels built around running, cycling, triathlon, weightlifting and CrossFit",
      },
      {
        title: "Home sample kit",
        description: "Finger-prick kit posted to you and returned by post",
      },
      {
        title: "Doctor-reviewed results",
        description: "EDGE states results are reviewed by a sports doctor",
      },
    ],
    whyChoose: {
      title: "About EDGE",
      items: [
        {
          bold: "Sport focus:",
          text: "Panels grouped by sport and sex, with exact prices shown per test",
        },
        {
          bold: "Data security:",
          text: "EDGE states it is ISO 27001 certified",
        },
      ],
    },
    quickInfo: {
      resultsDelivery: "Online results with sports doctor review",
    },
    ctaText:
      "Book with EDGE on its website. Prices and availability are checked against the provider's own pages.",
    ctaButtonText: "Book",
    aboutText: "blood test taken with a home finger-prick kit.",
    canonicalBase: "https://myhealthcheckup.co.uk/provider/sports-blood-tests",
  },
};

export const getProviderConfig = (
  providerId: string,
): ProviderConfig | undefined => {
  return providerConfigs[providerId];
};
