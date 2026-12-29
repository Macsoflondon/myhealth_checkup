import { CompareTestData } from "@/types";

export const londonLabCompareData: Omit<
  CompareTestData,
  "collection_routes"
>[] = [
  {
    id: "lml-general-health",
    category: "General Health",
    name: "General Health Screen",
    provider: "London Medical Laboratory",
    price: 89,
    available: true,
    description:
      "Comprehensive health screening covering essential health markers.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "12 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-vitamin-profile",
    category: "Vitamins",
    name: "Vitamin Profile",
    provider: "London Medical Laboratory",
    price: 129,
    available: true,
    description: "Complete vitamin status assessment including key vitamins.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "8 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-hormone-check",
    category: "Hormone",
    name: "Hormone Check",
    provider: "London Medical Laboratory",
    price: 149,
    available: true,
    description: "Comprehensive hormone panel for hormonal health assessment.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "10 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-thyroid-advanced",
    category: "Thyroid",
    name: "Advanced Thyroid Function",
    provider: "London Medical Laboratory",
    price: 99,
    available: true,
    description:
      "Detailed thyroid function assessment with comprehensive markers.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "6 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-fertility-female",
    category: "Fertility",
    name: "Female Fertility Profile",
    provider: "London Medical Laboratory",
    price: 179,
    available: true,
    description:
      "Comprehensive fertility assessment for women planning pregnancy.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "8 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-fertility-male",
    category: "Fertility",
    name: "Male Fertility Profile",
    provider: "London Medical Laboratory",
    price: 169,
    available: true,
    description:
      "Complete fertility screening for men assessing reproductive health.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "7 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-heart-health",
    category: "Heart Health",
    name: "Heart Health Profile",
    provider: "London Medical Laboratory",
    price: 119,
    available: true,
    description:
      "Cardiovascular health assessment including key cardiac markers.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "9 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
  {
    id: "lml-diabetes-screen",
    category: "Diabetes",
    name: "Diabetes Screening",
    provider: "London Medical Laboratory",
    price: 79,
    available: true,
    description: "Essential diabetes screening to monitor blood sugar levels.",
    features: {
      turnaround: "24-72 hours",
      collection: "Venous (clinic)",
      bioMarkers: "5 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-london-medical.webp",
  },
];
