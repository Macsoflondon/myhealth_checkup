/**
 * Cancer biomarker groupings and clinical significance data
 */

export interface CancerBiomarker {
  id: string;
  name: string;
  description: string;
  clinicalSignificance: string;
  cancerTypes: string[];
}

export interface CancerType {
  id: string;
  name: string;
  description: string;
  /** Whole words that put a test in this group when its name holds one. */
  nameTerms: string[];
  biomarkers: string[];
  gender?: "male" | "female" | "all";
}

export const CANCER_BIOMARKERS: CancerBiomarker[] = [
  {
    id: "psa-total",
    name: "PSA (Total)",
    description:
      "Prostate-Specific Antigen measures a protein produced by prostate cells.",
    clinicalSignificance:
      "Elevated levels may indicate prostate cancer, benign prostatic hyperplasia, or prostatitis.",
    cancerTypes: ["prostate"],
  },
  {
    id: "psa-free",
    name: "Free PSA",
    description: "Measures the unbound form of PSA in the blood.",
    clinicalSignificance:
      "Doctors can use the ratio of free to total PSA to read a borderline result.",
    cancerTypes: ["prostate"],
  },
  {
    id: "ca125",
    name: "CA-125",
    description:
      "Cancer Antigen 125 is a protein found on the surface of many ovarian cancer cells.",
    clinicalSignificance:
      "Elevated levels may indicate ovarian cancer, endometriosis, or other conditions.",
    cancerTypes: ["ovarian"],
  },
  {
    id: "cea",
    name: "CEA",
    description:
      "Carcinoembryonic Antigen is a protein that may be elevated in certain cancers.",
    clinicalSignificance:
      "Used primarily for monitoring colorectal cancer treatment and recurrence.",
    cancerTypes: ["bowel", "colorectal", "lung", "breast"],
  },
  {
    id: "afp",
    name: "AFP (Alpha-Fetoprotein)",
    description: "A protein produced by the liver during fetal development.",
    clinicalSignificance:
      "Elevated levels in adults may indicate liver cancer or testicular cancer.",
    cancerTypes: ["liver", "testicular"],
  },
  {
    id: "ca19-9",
    name: "CA 19-9",
    description:
      "Cancer Antigen 19-9 is associated with pancreatic and other gastrointestinal cancers.",
    clinicalSignificance:
      "Primarily used for monitoring pancreatic cancer treatment.",
    cancerTypes: ["pancreatic", "bile-duct", "stomach"],
  },
  {
    id: "ca15-3",
    name: "CA 15-3",
    description: "Cancer Antigen 15-3 is associated with breast cancer.",
    clinicalSignificance:
      "Used for monitoring breast cancer treatment and detecting recurrence.",
    cancerTypes: ["breast"],
  },
  {
    id: "fit",
    name: "FIT (Faecal Immunochemical Test)",
    description: "Detects hidden blood in stool samples.",
    clinicalSignificance:
      "Blood in a stool sample can be a sign of bowel cancer or polyps. It often has other causes.",
    cancerTypes: ["bowel", "colorectal"],
  },
];

export const CANCER_TYPES: CancerType[] = [
  {
    id: "all",
    name: "All Cancer Tests",
    description: "View all available cancer screening tests",
    nameTerms: [],
    biomarkers: [],
  },
  {
    id: "prostate",
    name: "Prostate Cancer",
    description: "Tests that measure PSA",
    nameTerms: ["psa", "prostate"],
    biomarkers: ["psa-total", "psa-free"],
    gender: "male",
  },
  {
    id: "ovarian",
    name: "Ovarian Cancer",
    description: "Tests that measure CA-125",
    nameTerms: ["ovarian", "ovary"],
    biomarkers: ["ca125"],
    gender: "female",
  },
  {
    id: "bowel",
    name: "Bowel Cancer",
    description: "Stool tests for hidden blood, and CEA blood tests",
    nameTerms: ["bowel", "colorectal", "colon"],
    biomarkers: ["cea", "fit"],
    gender: "all",
  },
  {
    id: "breast",
    name: "Breast Cancer",
    description: "Blood markers associated with breast cancer",
    nameTerms: ["breast", "brca"],
    biomarkers: ["ca15-3", "cea"],
    gender: "female",
  },
  {
    id: "liver",
    name: "Liver Cancer",
    description: "Tests that measure AFP",
    nameTerms: ["liver", "hepatocellular"],
    biomarkers: ["afp"],
    gender: "all",
  },
  {
    id: "multi",
    name: "Multi-Cancer Panels",
    description: "Comprehensive panels testing multiple cancer markers",
    nameTerms: ["multi-cancer"],
    biomarkers: ["psa-total", "ca125", "cea", "afp", "ca19-9", "ca15-3"],
    gender: "all",
  },
];

export function getCancerTypeById(id: string): CancerType | undefined {
  return CANCER_TYPES.find((type) => type.id === id);
}
