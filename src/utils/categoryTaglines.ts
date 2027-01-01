import { ownEntry } from "@/lib/own-entry";
import { capitaliseFirst } from "@/lib/display-label";

/**
 * Display-friendly category names
 */
const categoryDisplayNames: Record<string, string> = {
  hormones: "Hormone tests",
  "hormone-tests": "Hormone tests",
  "women's health": "Women's health",
  "womens-health": "Women's health",
  "men's health": "Men's health",
  "mens-health": "Men's health",
  fertility: "Fertility tests",
  "general health": "General health",
  "general-health": "General health",
  thyroid: "Thyroid tests",
  "cancer screening": "Cancer screening",
  "cancer-screening": "Cancer screening",
  nutrition: "Nutrition tests",
  "heart health": "Heart health",
  "heart-health": "Heart health",
  diabetes: "Diabetes tests",
  "sports-performance": "Sports performance",
  "sports-performance-tests": "Sports performance tests",
  "fitness-health": "Sports-fitness health",
  "at-home-tests": "At home test kits",
  "longevity-tests": "Longevity tests",
  "iron-tests": "Iron tests",
  "energy-tests": "Energy tests",
  "nutrition-tests": "Nutrition tests",
  "allergy-testing": "Allergy testing",
  "sexual-health": "Sexual health",
  "gp-monitoring": "GP monitoring",
  "antibody-tests": "Antibody tests",
  "infection-tests": "Infection tests",
  "immunity-tests": "Immunity tests",
  "autoimmunity-tests": "Autoimmunity tests",
  "liver-health": "Liver health",
  "kidney-health": "Kidney health",
  "weight-loss-tests": "Weight loss tests",
  "popular-tests": "Popular tests",
  vitamins: "Vitamin and mineral tests",
  "vitamin-mineral": "Vitamin and mineral tests",
};

export function getCategoryDisplayName(category: string): string {
  const normalised = category.toLowerCase().trim();
  return (
    ownEntry(categoryDisplayNames, normalised) ||
    capitaliseFirst(category.split("-").join(" ").toLowerCase())
  );
}
