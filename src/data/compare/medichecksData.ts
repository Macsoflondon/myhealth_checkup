import { CompareTestData } from "@/types";

export const medichecksCompareData: Omit<
  CompareTestData,
  "collection_routes"
>[] = [
  {
    id: "medichecks-testosterone",
    category: "Hormone",
    name: "Testosterone Blood Test",
    provider: "Medichecks",
    price: 29,
    available: true,
    description:
      "Comprehensive testosterone level assessment for hormonal health monitoring.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-male-hormone",
    category: "Hormone",
    name: "Male Hormone Blood Test",
    provider: "Medichecks",
    price: 79,
    available: true,
    description:
      "Complete male hormone panel for comprehensive hormonal health assessment.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-ultimate-performance",
    category: "Sports Performance",
    name: "Ultimate Performance Blood Test",
    provider: "Medichecks",
    price: 199,
    available: true,
    description:
      "Advanced testing for athletes and active individuals seeking optimal performance.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-advanced-thyroid",
    category: "Thyroid",
    name: "Advanced Thyroid Function Blood Test",
    provider: "Medichecks",
    price: 89,
    available: true,
    description:
      "Comprehensive thyroid function assessment including key thyroid hormones.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-well-woman-advanced",
    category: "Women's Health",
    name: "Advanced Well Woman Blood Test",
    provider: "Medichecks",
    price: 159,
    available: true,
    description:
      "Comprehensive health check tailored specifically for women's health needs.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-well-man-advanced",
    category: "Men's Health",
    name: "Advanced Well Man Blood Test",
    provider: "Medichecks",
    price: 159,
    available: true,
    description:
      "Complete health assessment designed specifically for men's health monitoring.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-thyroid-function",
    category: "Thyroid",
    name: "Thyroid Function Blood Test",
    provider: "Medichecks",
    price: 45,
    available: true,
    description:
      "Essential thyroid function screening to monitor thyroid health.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
  {
    id: "medichecks-vitamin-d",
    category: "Vitamins",
    name: "Vitamin D Blood Test",
    provider: "Medichecks",
    price: 39,
    available: true,
    description:
      "Essential vitamin D level testing for bone and immune health.",
    features: {
      turnaround: "1-3 days",
      collection: "Finger-prick or Venous",
      bioMarkers: "4 biomarkers",
    },
    providerLogo: "/lovable-uploads/provider-medichecks-new-v3.webp",
  },
];
