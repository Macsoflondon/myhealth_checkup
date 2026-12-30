import type { EducationalPanel } from "@/services/educational-test-catalogue";

interface TestBiomarkerSection {
  title: string;
  markers: string[];
}

interface TestHighlight {
  title: string;
  items: string[];
  bgColor?: string;
  textColor?: string;
}

interface TestFeatureBadge {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}

export interface TestPageData {
  // Meta information
  title: string;
  description: string;
  category: string;
  breadcrumbTitle: string;

  // SEO
  metaTitle: string;
  metaDescription: string;

  // Content
  biomarkerSections: TestBiomarkerSection[];
  highlights?: TestHighlight[];
  whyChooseItems: string[];
  whyChooseTitle?: string;
  featureBadges: TestFeatureBadge[];

  // Providers
  panel: EducationalPanel;
}
