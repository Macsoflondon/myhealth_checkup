import { ownEntry } from "@/lib/own-entry";
import {
  Heart,
  Baby,
  Users,
  Activity,
  Shield,
  FlaskConical,
  Droplet,
  TrendingUp,
  Sparkles,
  Scale,
  Sun,
  Dna,
  Zap,
  Target,
  Microscope,
  Stethoscope,
  Apple,
  Flame,
  LucideIcon,
} from "lucide-react";
import {
  capitaliseFirst,
  labelMidSentence,
  withoutTestsSuffix,
} from "@/lib/display-label";
import { getCategoryDisplayName } from "@/utils/categoryTaglines";

interface CompareBenefit {
  icon: LucideIcon;
  title: string;
  description: string;
}

export interface CompareHeader {
  title: string;
  benefits: [CompareBenefit, CompareBenefit, CompareBenefit];
}

const MAP: Record<string, CompareHeader> = {
  "womens-health": {
    title: "Women's health blood tests",
    benefits: [
      {
        icon: Heart,
        title: "Hormone Balance",
        description: "Oestradiol, progesterone, FSH and LH, by test",
      },
      {
        icon: Baby,
        title: "Fertility planning",
        description: "Comprehensive fertility and reproductive insights",
      },
      {
        icon: Users,
        title: "Lifelong wellness",
        description: "Panels for periods, fertility and menopause",
      },
    ],
  },
  "mens-health": {
    title: "Men's health blood tests",
    benefits: [
      {
        icon: Activity,
        title: "Performance & energy",
        description: "Track testosterone, vitality and athletic markers",
      },
      {
        icon: Shield,
        title: "Prostate & risk",
        description: "PSA and related prostate markers",
      },
      {
        icon: Heart,
        title: "Cardiovascular Health",
        description: "Monitor heart, cholesterol and metabolic markers",
      },
    ],
  },
  hormones: {
    title: "Hormone blood tests",
    benefits: [
      {
        icon: Scale,
        title: "Understand your balance",
        description: "The level of each hormone the test measures",
      },
      {
        icon: TrendingUp,
        title: "Track changes",
        description: "Monitor levels with age, lifestyle or treatment",
      },
      {
        icon: Sparkles,
        title: "What a result means",
        description: "A result outside the range is a reason to see your GP",
      },
    ],
  },
  thyroid: {
    title: "Thyroid blood tests",
    benefits: [
      {
        icon: Activity,
        title: "Full thyroid picture",
        description: "TSH, T3, T4 and antibodies in a single panel",
      },
      {
        icon: Zap,
        title: "Energy & metabolism",
        description:
          "Markers doctors check for fatigue, weight or temperature changes",
      },
      {
        icon: TrendingUp,
        title: "Treatment tracking",
        description: "Monitor thyroid function and medication response",
      },
    ],
  },
  "general-health": {
    title: "General health blood tests",
    benefits: [
      {
        icon: Stethoscope,
        title: "Whole-body overview",
        description: "Compare how many biomarkers each panel measures",
      },
      {
        icon: Shield,
        title: "Several systems",
        description: "One panel can cover liver, kidney and blood sugar",
      },
      {
        icon: TrendingUp,
        title: "Track over time",
        description: "Compare one result with the next",
      },
    ],
  },
  fertility: {
    title: "Fertility blood tests",
    benefits: [
      {
        icon: Baby,
        title: "Reproductive insight",
        description: "Key hormones for conception planning",
      },
      {
        icon: Dna,
        title: "Ovarian reserve",
        description: "AMH and related markers for egg reserve",
      },
      {
        icon: Target,
        title: "Inform next steps",
        description: "Decide on timing, treatment or specialist support",
      },
    ],
  },
  "heart-health": {
    title: "Heart health blood tests",
    benefits: [
      {
        icon: Heart,
        title: "Cardiac risk profile",
        description: "Cholesterol, lipids and inflammation markers",
      },
      {
        icon: Activity,
        title: "Beyond cholesterol",
        description: "Some tests add ApoB, lipoprotein(a) or hs-CRP",
      },
      {
        icon: TrendingUp,
        title: "Track improvements",
        description: "Compare one result with the next",
      },
    ],
  },
  diabetes: {
    title: "Diabetes blood tests",
    benefits: [
      {
        icon: Droplet,
        title: "Blood sugar control",
        description: "HbA1c and glucose, by test",
      },
      {
        icon: Shield,
        title: "Insulin resistance",
        description: "Some tests add fasting insulin or HOMA-IR",
      },
      {
        icon: TrendingUp,
        title: "Manage & monitor",
        description: "Track control and treatment response",
      },
    ],
  },
  vitamins: {
    title: "Vitamin & mineral blood tests",
    benefits: [
      {
        icon: Sun,
        title: "Spot deficiencies",
        description: "Vitamin D, B12, iron and more",
      },
      {
        icon: Apple,
        title: "Optimise nutrition",
        description: "Ask your GP or a pharmacist before you take a supplement",
      },
      {
        icon: Zap,
        title: "Low levels",
        description: "Your GP can say what a low result means for you",
      },
    ],
  },
  "cancer-screening": {
    title: "Cancer screening blood tests",
    benefits: [
      {
        icon: Microscope,
        title: "Tumour markers",
        description: "A raised marker needs more tests. It is not a diagnosis",
      },
      {
        icon: Shield,
        title: "Beside NHS screening",
        description:
          "A private test does not replace an NHS screening invitation",
      },
      {
        icon: Target,
        title: "Targeted markers",
        description: "Specific tumour and risk markers",
      },
    ],
  },
  menopause: {
    title: "Menopause blood tests",
    benefits: [
      {
        icon: Sparkles,
        title: "Hormone clarity",
        description: "FSH, LH and oestradiol, by test",
      },
      {
        icon: Flame,
        title: "Symptom insight",
        description: "See your GP about hot flushes, sleep or mood changes",
      },
      {
        icon: Target,
        title: "Confident decisions",
        description: "Talk to your GP about your options, such as HRT",
      },
    ],
  },
  "female-fertility": {
    title: "Female fertility blood tests",
    benefits: [
      {
        icon: Dna,
        title: "Ovarian reserve",
        description: "AMH and key reproductive hormones",
      },
      {
        icon: Baby,
        title: "Cycle health",
        description: "Understand ovulation and cycle hormones",
      },
      {
        icon: Target,
        title: "Conception planning",
        description: "Data to guide your fertility journey",
      },
    ],
  },
  "female-hormones": {
    title: "Female hormone blood tests",
    benefits: [
      {
        icon: Scale,
        title: "Hormone Balance",
        description: "Oestrogen, progesterone and testosterone insights",
      },
      {
        icon: Heart,
        title: "Mood & energy",
        description: "Your GP can say what a result means for your symptoms",
      },
      {
        icon: TrendingUp,
        title: "Track over time",
        description: "Monitor cycles, perimenopause and treatment",
      },
    ],
  },
  pcos: {
    title: "PCOS blood tests",
    benefits: [
      {
        icon: Scale,
        title: "Hormonal profile",
        description: "Testosterone, LH/FSH ratio and key markers",
      },
      {
        icon: Droplet,
        title: "Insulin & metabolism",
        description: "Glucose and insulin resistance markers",
      },
      {
        icon: Target,
        title: "Manage symptoms",
        description: "Your GP can explain a result and your options",
      },
    ],
  },
  "male-hormones": {
    title: "Male hormone blood tests",
    benefits: [
      {
        icon: Activity,
        title: "Testosterone levels",
        description: "Total and free testosterone with key partners",
      },
      {
        icon: Zap,
        title: "Energy & drive",
        description: "Your GP can say what a result means for your symptoms",
      },
      {
        icon: TrendingUp,
        title: "Track & optimise",
        description: "Monitor TRT or lifestyle changes",
      },
    ],
  },
  "male-fertility": {
    title: "Male fertility blood tests",
    benefits: [
      {
        icon: Dna,
        title: "Reproductive Hormones",
        description: "Testosterone, FSH, LH and prolactin",
      },
      {
        icon: Microscope,
        title: "Sperm health context",
        description: "Hormone levels, or a sperm sample, by test",
      },
      {
        icon: Target,
        title: "Inform next steps",
        description: "Data to guide fertility planning",
      },
    ],
  },
  testosterone: {
    title: "Testosterone blood tests",
    benefits: [
      {
        icon: Activity,
        title: "Total & free",
        description: "Full testosterone picture with SHBG",
      },
      {
        icon: Zap,
        title: "Vitality markers",
        description: "Energy, mood and performance context",
      },
      {
        icon: TrendingUp,
        title: "TRT monitoring",
        description: "Compare levels over time with your clinician",
      },
    ],
  },
  prostate: {
    title: "Prostate blood tests",
    benefits: [
      {
        icon: Shield,
        title: "PSA tests",
        description: "PSA can rise with cancer and with other conditions",
      },
      {
        icon: Microscope,
        title: "Your own risk",
        description: "Age, family history and ethnicity affect your risk",
      },
      {
        icon: Target,
        title: "See your GP first",
        description: "Your GP explains the benefits and risks of a PSA test",
      },
    ],
  },
  amh: {
    title: "AMH blood tests",
    benefits: [
      {
        icon: Dna,
        title: "Ovarian reserve",
        description: "Anti-Müllerian Hormone for egg reserve",
      },
      {
        icon: Baby,
        title: "Fertility planning",
        description: "Clinics use AMH to plan fertility treatment",
      },
      {
        icon: Target,
        title: "Personal baseline",
        description: "Track changes over time",
      },
    ],
  },
};

const FALLBACK_BENEFITS: [CompareBenefit, CompareBenefit, CompareBenefit] = [
  {
    icon: Shield,
    title: "Accreditation from the registers",
    description:
      "A UKAS or CQC badge shows only where we hold the register reference",
  },
  {
    icon: FlaskConical,
    title: "Transparent pricing",
    description: "Clear, side-by-side test comparisons",
  },
  {
    icon: Zap,
    title: "Result times",
    description: "Each test shows the time its provider states",
  },
];

export function getCompareHeader(slug?: string | null): CompareHeader {
  if (!slug || slug === "all") {
    return {
      title: "Compare private blood tests",
      benefits: FALLBACK_BENEFITS,
    };
  }
  const hit = ownEntry(MAP, slug);
  if (hit) return hit;
  const display = getCategoryDisplayName(slug);
  return {
    title: `${capitaliseFirst(labelMidSentence(withoutTestsSuffix(display)))} blood tests`,
    benefits: FALLBACK_BENEFITS,
  };
}
