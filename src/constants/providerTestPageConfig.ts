import { PROVIDER_LOGO_ASSETS } from "@/constants/providerLogoAssets";
// Provider-specific configuration for test detail pages
// This file contains all the unique content for each provider

export interface ProviderFeature {
  title: string;
  description: string;
}

export interface ProviderSampleOption {
  icon: "home" | "clinic";
  title: string;
  description: string;
}

export interface ProviderWhyChoose {
  title: string;
  items: Array<{
    bold: string;
    text: string;
  }>;
}

export interface ProviderQuickInfo {
  sampleType: string;
  labProcessing: string;
  resultsDelivery: string;
  supportPhone?: string;
  supportEmail?: string;
}

export interface ProviderConfig {
  id: string;
  name: string;
  logo: string;
  turnaround: string;
  badgeText: string;
  features: ProviderFeature[];
  sampleOptions: ProviderSampleOption[];
  whyChoose: ProviderWhyChoose;
  quickInfo: ProviderQuickInfo;
  ctaText: string;
  ctaButtonText: string;
  aboutText: string;
  canonicalBase: string;
}

export const providerConfigs: Record<string, ProviderConfig> = {
  medichecks: {
    id: "medichecks",
    name: "Medichecks",
    logo: "/lovable-uploads/provider-medichecks-new-v3.webp",
    turnaround: "3 working days",
    badgeText: "Medichecks Blood Test",
    features: [
      {
        title: "Doctor's report",
        description:
          "Medichecks states a doctor reviews results and writes a report",
      },
      {
        title: "UKAS accredited labs",
        description:
          "Established in 2001 with ISO 15189 accredited laboratories",
      },
      {
        title: "Results in 3 working days",
        description: "Medichecks' estimate; not guaranteed",
      },
      {
        title: "Free delivery",
        description: "Medichecks lists free delivery of home kits",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Venous draw at a clinic (+£35)",
        description:
          "Visit one of Medichecks' national clinic partners for a nurse to take your venous blood sample from a vein in your arm. Instructions on how to book are emailed after order processing.",
      },
      {
        icon: "home",
        title: "Venous draw at home with a nurse (+£59)",
        description:
          "Book a home nurse appointment for a nurse to take your venous blood sample from a vein in your arm at your convenience.",
      },
      {
        icon: "clinic",
        title: "Self-arrange professional collection (free)",
        description:
          "Make an appointment at a phlebotomy clinic to have your venous blood sample taken. You will be responsible for arranging your appointment and any additional fees.",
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
          text: "A clinic visit, a home nurse visit or a collection you arrange yourself",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood sample",
      labProcessing: "UKAS accredited laboratories",
      resultsDelivery: "Medichecks online dashboard with doctor's report",
      supportPhone: "03450 600 600",
    },
    ctaText:
      "Book your test on the Medichecks website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel analysed in a UKAS-accredited laboratory, with results in the Medichecks online dashboard.",
    canonicalBase: "https://myhealthcheckup.co.uk/medichecks",
  },

  "goodbody-clinic": {
    id: "goodbody-clinic",
    name: "Goodbody Clinic",
    logo: PROVIDER_LOGO_ASSETS["goodbody-clinic"].src,
    turnaround: "2-3 working days",
    badgeText: "Goodbody Clinic Blood Test",
    features: [
      {
        title: "Professional collection",
        description: "Trained phlebotomists at all locations",
      },
      {
        title: "UKAS accredited",
        description: "ISO 15189 laboratories and CQC-regulated clinics",
      },
      {
        title: "Results in 2 to 3 working days",
        description: "Goodbody Clinic's typical turnaround; not guaranteed",
      },
      {
        title: "Walk-in available",
        description: "Pre-booked or walk-in appointments",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Pharmacy clinic visit",
        description:
          "Professional venous blood collection at Goodbody Clinic pharmacy locations across the UK. Walk-in or pre-booked appointments available.",
      },
      {
        icon: "home",
        title: "Home nurse visit",
        description:
          "A qualified nurse visits your home to collect your blood sample. Available in select areas for an additional fee.",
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
          text: "Trained phlebotomists take a venous blood sample",
        },
        {
          bold: "Laboratory:",
          text: "UKAS-accredited laboratories and CQC-regulated clinics",
        },
        {
          bold: "Results:",
          text: "An online portal, with clinical interpretation",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood draw",
      labProcessing: "UKAS ISO 15189 accredited",
      resultsDelivery: "Online portal with detailed report",
      supportPhone: "020 7099 6657",
      supportEmail: "info@goodbodyclinic.com",
    },
    ctaText:
      "Book your test on the Goodbody Clinic website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel with a venous blood draw at a Goodbody Clinic pharmacy, analysed in a UKAS-accredited laboratory.",
    canonicalBase: "https://myhealthcheckup.co.uk/goodbody",
  },

  randox: {
    id: "randox",
    name: "Randox Health",
    logo: PROVIDER_LOGO_ASSETS.randox.src,
    turnaround: "3-5 working days",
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
    sampleOptions: [
      {
        icon: "clinic",
        title: "Randox Health clinic",
        description:
          "Visit a Randox Health clinic, where staff take a venous blood sample.",
      },
      {
        icon: "home",
        title: "Home collection kit",
        description:
          "Some tests offer a home finger-prick kit with prepaid return postage.",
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
          text: "Randox laboratories, which Randox states are ISO certified",
        },
        {
          bold: "Turnaround:",
          text: "Randox lists results in 3 to 5 working days for most tests; not guaranteed",
        },
        {
          bold: "Results:",
          text: "An online portal, with a consultation",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood draw",
      labProcessing: "Randox laboratories (ISO certified)",
      resultsDelivery: "Online portal with consultation",
      supportPhone: "0800 2545 130",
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
    turnaround: "2 working days",
    badgeText: "Lola Health Blood Test",
    features: [
      {
        title: "At-home phlebotomy",
        description: "A phlebotomist takes a venous blood sample at your home",
      },
      {
        title: "Doctor reviewed",
        description: "Lola Health states doctors review all results",
      },
      {
        title: "UKAS-accredited labs",
        description: "UKAS-accredited laboratories (ISO 15189)",
      },
      {
        title: "Mobile app results",
        description: "Results arrive in the Lola Health app",
      },
    ],
    sampleOptions: [
      {
        icon: "home",
        title: "At-home phlebotomy",
        description:
          "A trained phlebotomist visits your home or workplace to take a venous blood sample.",
      },
      {
        icon: "clinic",
        title: "Partner clinic visit",
        description:
          "Visit a Lola Health partner clinic for a venous blood draw if you prefer.",
      },
    ],
    whyChoose: {
      title: "About Lola Health",
      items: [
        {
          bold: "Collection:",
          text: "A trained phlebotomist takes a venous sample at home, not a finger-prick",
        },
        {
          bold: "Laboratory:",
          text: "UKAS-accredited laboratories (ISO 15189)",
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
      sampleType: "Venous blood (at-home phlebotomy)",
      labProcessing: "UKAS-accredited laboratories (ISO 15189)",
      resultsDelivery: "Lola Health app with doctor insights",
      supportEmail: "support@lolahealth.com",
    },
    ctaText:
      "Book your test on the Lola Health website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel with a venous blood draw at home, analysed in a UKAS-accredited laboratory (ISO 15189).",
    canonicalBase: "https://myhealthcheckup.co.uk/lola-health",
  },

  "london-medical-laboratory": {
    id: "london-medical-laboratory",
    name: "London Medical Laboratory",
    logo: PROVIDER_LOGO_ASSETS["london-medical-laboratory"].src,
    turnaround: "1-2 working days",
    badgeText: "London Medical Laboratory Test",
    features: [
      {
        title: "Express results",
        description:
          "London Medical Laboratory lists same-day results for some tests",
      },
      {
        title: "UKAS accredited",
        description: "ISO 15189 accredited laboratory",
      },
      {
        title: "Central London location",
        description: "A clinic on Harley Street",
      },
      {
        title: "Doctor review",
        description: "Specialist doctor review available",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Harley Street clinic",
        description:
          "Visit the London Medical Laboratory clinic on Harley Street for a venous blood draw.",
      },
      {
        icon: "home",
        title: "Home collection service",
        description:
          "A phlebotomist visits your home in Greater London to take your sample.",
      },
    ],
    whyChoose: {
      title: "About London Medical Laboratory",
      items: [
        {
          bold: "Turnaround:",
          text: "London Medical Laboratory lists same-day and next-day results for most tests; not guaranteed",
        },
        {
          bold: "Laboratory:",
          text: "UKAS-accredited to ISO 15189",
        },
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
      sampleType: "Venous blood draw",
      labProcessing: "London Medical Laboratory (UKAS)",
      resultsDelivery: "Online portal or email delivery",
      supportPhone: "020 7183 0244",
      supportEmail: "info@londonmedicallaboratory.com",
    },
    ctaText:
      "Book your test on the London Medical Laboratory website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel analysed in London Medical Laboratory's UKAS-accredited laboratory, with optional specialist doctor review.",
    canonicalBase: "https://myhealthcheckup.co.uk/london-medical-laboratory",
  },

  clinilabs: {
    id: "clinilabs",
    name: "Clinilabs",
    logo: PROVIDER_LOGO_ASSETS.clinilabs.src,
    turnaround: "2-5 working days",
    badgeText: "Clinilabs Blood Test",
    features: [
      {
        title: "UKAS accredited labs",
        description: "ISO 15189 accredited laboratories",
      },
      {
        title: "Nationwide coverage",
        description: "Clinic locations available across the UK",
      },
      {
        title: "Results in 2 to 5 working days",
        description: "Clinilabs' typical turnaround; not guaranteed",
      },
      {
        title: "Test range",
        description:
          "Blood tests for general health, hormones, vitamins and more",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Clinic visit",
        description:
          "Visit a Clinilabs partner clinic, where a trained phlebotomist takes a venous blood sample.",
      },
    ],
    whyChoose: {
      title: "About Clinilabs",
      items: [
        {
          bold: "Laboratory:",
          text: "ISO 15189 accredited laboratories",
        },
        {
          bold: "Tests:",
          text: "General health, hormones, vitamins and more",
        },
        {
          bold: "Clinics:",
          text: "Partner clinics across the UK",
        },
        {
          bold: "Results:",
          text: "Online results, typically in 2 to 5 working days",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood draw",
      labProcessing: "ISO 15189 accredited laboratories",
      resultsDelivery: "Secure online portal",
    },
    ctaText:
      "Book your test on the Clinilabs website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel analysed in ISO 15189 accredited laboratories, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/clinilabs",
  },

  "london-health-company": {
    id: "london-health-company",
    name: "London Health Company",
    logo: PROVIDER_LOGO_ASSETS["london-health-company"].src,
    turnaround: "2-4 working days",
    badgeText: "London Health Company Blood Test",
    features: [
      {
        title: "Professional phlebotomy",
        description: "Trained phlebotomists take your sample",
      },
      {
        title: "London-Based",
        description: "Clinic locations across London",
      },
      {
        title: "Test range",
        description: "Blood tests and health checks",
      },
      {
        title: "Results in 2 to 4 working days",
        description:
          "London Health Company's typical turnaround; not guaranteed",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Clinic visit",
        description:
          "Visit a London Health Company clinic, where a trained phlebotomist takes a venous blood sample.",
      },
    ],
    whyChoose: {
      title: "About London Health Company",
      items: [
        {
          bold: "Clinics:",
          text: "Several clinic locations across London",
        },
        {
          bold: "Collection:",
          text: "Trained phlebotomists take a venous blood sample",
        },
        {
          bold: "Tests:",
          text: "Blood tests and health screening panels",
        },
        {
          bold: "Results:",
          text: "Online results, typically in 2 to 4 working days",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood draw",
      labProcessing: "Accredited laboratory partners",
      resultsDelivery: "Online portal delivery",
    },
    ctaText:
      "Book your test on the London Health Company website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel with a venous blood draw at a London Health Company clinic, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/london-health-company",
  },

  "medical-diagnosis": {
    id: "medical-diagnosis",
    name: "Medical Diagnosis",
    logo: PROVIDER_LOGO_ASSETS["medical-diagnosis"].src,
    turnaround: "2-5 working days",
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
      {
        title: "Accredited laboratories",
        description: "UKAS-accredited partner laboratories",
      },
      {
        title: "Results online",
        description: "Online results, typically in 2 to 5 working days",
      },
    ],
    sampleOptions: [
      {
        icon: "clinic",
        title: "Clinic visit",
        description:
          "Visit a Medical Diagnosis clinic, where trained staff take a venous blood sample.",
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
          bold: "Laboratory:",
          text: "UKAS-accredited partner laboratories",
        },
        {
          bold: "Collection:",
          text: "Venous blood draws at Medical Diagnosis clinics",
        },
        {
          bold: "Results:",
          text: "Online results, typically in 2 to 5 working days",
        },
      ],
    },
    quickInfo: {
      sampleType: "Venous blood draw",
      labProcessing: "Accredited laboratory partners",
      resultsDelivery: "Secure online portal",
      supportPhone: "020 3538 0930",
    },
    ctaText:
      "Book your test on the Medical Diagnosis website. We check prices and availability against its own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test panel with a venous blood draw at a Medical Diagnosis clinic, with results in a secure online portal.",
    canonicalBase: "https://myhealthcheckup.co.uk/medical-diagnosis",
  },

  // Service details from sportsbloodtests.co.uk (checked 07/11/2026).
  // Laboratory accreditation signed off by the site owner on 07/11/2026.
  "sports-blood-tests": {
    id: "sports-blood-tests",
    name: "EDGE",
    logo: PROVIDER_LOGO_ASSETS["sports-blood-tests"].src,
    turnaround: "2-3 working days (typical)",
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
      {
        title: "Accredited laboratory",
        description:
          "Samples analysed in UKAS ISO 15189 accredited laboratories",
      },
    ],
    sampleOptions: [
      {
        icon: "home",
        title: "Home finger-prick kit",
        description:
          "Collect a small capillary sample at home and post it to the laboratory.",
      },
      {
        icon: "clinic",
        title: "Partner clinic",
        description:
          "EDGE works with CQC-regulated partner clinics. Check booking options on the EDGE website.",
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
          bold: "Laboratory:",
          text: "Samples analysed in a UKAS ISO 15189 accredited laboratory",
        },
        {
          bold: "Turnaround:",
          text: "EDGE lists results in 2-3 working days for most tests; not guaranteed",
        },
        {
          bold: "Data security:",
          text: "EDGE states it is ISO 27001 certified",
        },
      ],
    },
    quickInfo: {
      sampleType: "Capillary (finger-prick) home kit",
      labProcessing: "UKAS ISO 15189 accredited laboratory",
      resultsDelivery: "Online results with sports doctor review",
    },
    ctaText:
      "Book with EDGE on its website. Prices and availability are checked against the provider's own pages.",
    ctaButtonText: "Book",
    aboutText:
      "blood test from EDGE, using a home finger-prick kit analysed in a UKAS ISO 15189 accredited laboratory.",
    canonicalBase: "https://myhealthcheckup.co.uk/provider/sports-blood-tests",
  },
};

export const getProviderConfig = (
  providerId: string,
): ProviderConfig | undefined => {
  return providerConfigs[providerId];
};
