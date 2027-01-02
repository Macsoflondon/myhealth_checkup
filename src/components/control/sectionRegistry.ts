/**
 * Section registry for the AI OS dashboard (Crux Control).
 *
 * Add a subsystem by appending an entry here: it appears in the sidebar, the
 * command palette and routes at /control/:slug. The former /admin/* pages live
 * here too, under the same slug, and /admin/:slug redirects to them.
 */
import type { ComponentType, LazyExoticComponent } from "react";
import { lazy } from "react";
import {
  Activity,
  Radar,
  Bot,
  ClipboardCheck,
  Building2,
  ScrollText,
  Bell,
  Search,
  Download,
  Gauge,
  Siren,
  Sparkles,
  MousePointerClick,
  BarChart3,
  PoundSterling,
  Plug,
  Handshake,
  LayoutDashboard,
  RefreshCw,
  Map as MapIcon,
  FlaskConical,
  ListChecks,
  Server,
  Timer,
  Globe,
  Stethoscope,
  History,
  FileSearch,
  BellRing,
  KeyRound,
  MessageSquareWarning,
  ShieldCheck,
  Share2,
  BadgeCheck,
} from "lucide-react";

type SectionStatus = "live" | "beta" | "stub";

export type SectionGroup =
  "command" | "growth" | "catalogue" | "operations" | "security" | "system";

export const SECTION_GROUPS: { id: SectionGroup; label: string }[] = [
  { id: "command", label: "Command" },
  { id: "growth", label: "Growth" },
  { id: "catalogue", label: "Catalogue and data" },
  { id: "operations", label: "Operations" },
  { id: "security", label: "Security" },
  { id: "system", label: "System" },
];

export interface ControlSection {
  slug: string;
  title: string;
  short: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  status: SectionStatus;
  group: SectionGroup;
  /** Shows the 7/28/90-day range picker in the header. */
  usesRange: boolean;
  component: LazyExoticComponent<ComponentType>;
}

export const DEFAULT_SECTION = "command";

export const CONTROL_SECTIONS: ControlSection[] = [
  {
    slug: "command",
    title: "Command centre",
    short: "Command",
    description:
      "AI briefing and the headline figures from every connected source.",
    icon: Sparkles,
    status: "live",
    group: "command",
    usesRange: true,
    component: lazy(() => import("./sections/CommandSection")),
  },
  {
    slug: "clicks",
    title: "Provider clicks",
    short: "Clicks",
    description:
      "Clicks from our pages to provider sites, with automated traffic separated out.",
    icon: MousePointerClick,
    status: "live",
    group: "growth",
    usesRange: true,
    component: lazy(() => import("./sections/ClicksSection")),
  },
  {
    slug: "traffic",
    title: "Traffic and search",
    short: "Traffic",
    description: "Google Analytics 4 and Google Search Console.",
    icon: BarChart3,
    status: "live",
    group: "growth",
    usesRange: true,
    component: lazy(() => import("./sections/TrafficSection")),
  },
  {
    slug: "revenue",
    title: "Revenue",
    short: "Revenue",
    description: "Affiliate commission from imported network reports.",
    icon: PoundSterling,
    status: "live",
    group: "growth",
    usesRange: true,
    component: lazy(() => import("./sections/RevenueSection")),
  },
  {
    slug: "affiliate",
    title: "Affiliate imports",
    short: "Affiliate imports",
    description:
      "Booking-link clicks and conversions imported from affiliate networks. Commission never affects ranking.",
    icon: Handshake,
    status: "live",
    group: "growth",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminAffiliatePage")),
  },
  {
    slug: "test-dashboard",
    title: "Test catalogue",
    short: "Test catalogue",
    description:
      "Master tests with every provider's listing, price and biomarker count.",
    icon: LayoutDashboard,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminTestDashboardPage")),
  },
  {
    slug: "scrapers",
    title: "Price sync and scrapers",
    short: "Price sync",
    description:
      "Run the live price sync for one provider or all, see each provider's last and next sync, and check scraper alerts and category mapping.",
    icon: RefreshCw,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminScraperDashboardPage")),
  },

  {
    slug: "test-mapper",
    title: "Test mapper",
    short: "Test mapper",
    description:
      "Find the same kind of test from different providers and group them, one approval at a time.",
    icon: MapIcon,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminTestMapperPage")),
  },
  {
    slug: "biomarker-audit",
    title: "Biomarker audit",
    short: "Biomarker audit",
    description:
      "Check stored biomarkers against each provider's live product page, then approve corrections one by one.",
    icon: FlaskConical,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminBiomarkerAuditPage")),
  },
  {
    slug: "biomarker-validation",
    title: "Biomarker validation",
    short: "Biomarker validation",
    description:
      "Active tests whose biomarker list is missing, empty or does not match the stated count.",
    icon: ListChecks,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminBiomarkerValidationPage")),
  },
  {
    slug: "accreditation-record",
    title: "Accreditation record",
    short: "Accreditation",
    description:
      "What backs each accreditation badge on the site, provider by provider. Read only.",
    icon: BadgeCheck,
    status: "live",
    group: "catalogue",
    usesRange: false,
    component: lazy(() => import("./sections/AccreditationRecordSection")),
  },
  {
    slug: "overview",
    title: "Platform health",
    short: "Platform health",
    description:
      "The health score, open incidents and alerts, price syncs and the size of the catalogue.",
    icon: Gauge,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/OverviewSection")),
  },
  {
    slug: "live",
    title: "Live operational metrics",
    short: "Live metrics",
    description:
      "Provider clicks, server function calls and failures, rate limits and blocked content in the last hour.",
    icon: Activity,
    status: "beta",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/LiveMetricsSection")),
  },
  {
    slug: "crawls",
    title: "Crawl and scrape centre",
    short: "Crawls",
    description: "Provider crawlers: status, history and manual controls.",
    icon: Radar,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/CrawlsSection")),
  },
  {
    slug: "automations",
    title: "Automation centre",
    short: "Automations",
    description: "Each scheduled job, when it runs and what its last run did.",
    icon: Bot,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/AutomationsSection")),
  },
  {
    slug: "audits",
    title: "Audit centre",
    short: "Audits",
    description:
      "Checks you can run now: test pictures, security findings, leaked passwords, the sitemap and IndexNow.",
    icon: ClipboardCheck,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/AuditsSection")),
  },
  {
    slug: "providers",
    title: "Provider monitoring",
    short: "Providers",
    description: "Per-provider catalogue, prices, biomarkers and changes.",
    icon: Building2,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/ProvidersSection")),
  },
  {
    slug: "logs",
    title: "System logs",
    short: "Logs",
    description:
      "Data changes, role changes, admin actions, server functions, clean-up jobs and AI calls. Search by day and by word.",
    icon: ScrollText,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/LogsSection")),
  },
  {
    slug: "notifications",
    title: "Notification centre",
    short: "Alerts",
    description:
      "Alerts from the test count check, the link check and refused calls, and the alert emails we sent.",
    icon: Bell,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/NotificationsSection")),
  },
  {
    slug: "complaints",
    title: "Complaints and feedback",
    short: "Complaints",
    description:
      "What people sent through the complaints form, and whether each message reached the support mailbox and was acknowledged.",
    icon: MessageSquareWarning,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("./sections/ComplaintsSection")),
  },
  {
    slug: "ops",
    title: "Operations status",
    short: "Ops status",
    description: "Cron jobs and edge functions over the last day.",
    icon: Server,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminOpsPage")),
  },
  {
    slug: "performance",
    title: "Runtime performance",
    short: "Performance",
    description: "Slowest edge functions, worst Web Vitals and cron durations.",
    icon: Timer,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminPerformancePage")),
  },
  {
    slug: "seo-status",
    title: "SEO status",
    short: "SEO status",
    description:
      "Crawlability signals: sitemap, robots.txt and live 404 checks for public routes.",
    icon: Globe,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminSeoStatusPage")),
  },
  {
    slug: "clinical-safety",
    title: "Clinical safety",
    short: "Clinical safety",
    description:
      "Open security incidents and failed AI calls, read again each 30 seconds, and the freeze that stops the price syncs.",
    icon: Stethoscope,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminClinicalSafetyPage")),
  },
  {
    slug: "change-log",
    title: "Change log",
    short: "Change log",
    description:
      "What admins changed, sent or opened, newest first. Security scans, security incidents, picture checks and plugin syncs keep their own records.",
    icon: History,
    status: "live",
    group: "operations",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminChangeLogPage")),
  },
  {
    slug: "soc-watch",
    title: "SOC watch",
    short: "SOC watch",
    description:
      "Read-only security operations monitoring and signal correlation.",
    icon: Siren,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("./sections/SocWatchSection")),
  },
  {
    slug: "audit-console",
    title: "Audit console",
    short: "Audit console",
    description: "Search and export the audit trail from every source.",
    icon: FileSearch,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminAuditConsolePage")),
  },
  {
    slug: "alert-routing",
    title: "Alert routing",
    short: "Alert routing",
    description:
      "Choose who receives each alert email. The audit console logs every change.",
    icon: BellRing,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminAlertRoutingPage")),
  },
  {
    slug: "encryption-status",
    title: "Encryption status",
    short: "Encryption",
    description:
      "Check encrypted personal data coverage and active encryption secrets before rotating keys.",
    icon: KeyRound,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminEncryptionStatusPage")),
  },
  {
    slug: "security-diff",
    title: "Security scan diff",
    short: "Security diff",
    description:
      "Snapshots of database security posture every 15 minutes, with changes between runs flagged. Also issues admin recovery tokens.",
    icon: ShieldCheck,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminSecurityDiffPage")),
  },
  {
    slug: "data-sharing",
    title: "Data sharing grants",
    short: "Data sharing",
    description:
      "Read-only trail of patient-issued FHIR sharing grants. Patients manage their own revocations.",
    icon: Share2,
    status: "live",
    group: "security",
    usesRange: false,
    component: lazy(() => import("@/pages/AdminDataSharingPage")),
  },
  {
    slug: "plugins",
    title: "Plugins and data sources",
    short: "Plugins",
    description:
      "Connect APIs, store credentials in Vault, run and inspect syncs.",
    icon: Plug,
    status: "live",
    group: "system",
    usesRange: false,
    component: lazy(() => import("./sections/PluginsSection")),
  },
  {
    slug: "search",
    title: "Global search",
    short: "Search",
    description:
      "Search master tests, provider tests, providers, scraper alerts and security incidents by name or id.",
    icon: Search,
    status: "live",
    group: "system",
    usesRange: false,
    component: lazy(() => import("./sections/SearchSection")),
  },
  {
    slug: "export",
    title: "Export centre",
    short: "Export",
    description:
      "CSV and JSON downloads of catalogue, click and alert data. No personal data.",
    icon: Download,
    status: "live",
    group: "system",
    usesRange: false,
    component: lazy(() => import("./sections/ExportSection")),
  },
];

/**
 * Retired slugs and where they now live. "analytics" read raw funnel_events
 * client-side (capped at 1,000 rows, automated clicks included); the Clicks
 * and Revenue sections replace it with server-side summaries. "data-refresh"
 * ran the older per-provider scrapers; the Price sync section runs the live
 * mhc-* jobs instead.
 */
export const SECTION_ALIASES: Record<string, string> = {
  analytics: "clicks",
  "data-refresh": "scrapers",
  "test-upload": "scrapers",
};

export const getSection = (slug: string) =>
  CONTROL_SECTIONS.find((s) => s.slug === slug);

/** The new address of a renamed section. Only names listed above count. */
export const sectionAlias = (slug: string): string | null =>
  Object.hasOwn(SECTION_ALIASES, slug) ? (SECTION_ALIASES[slug] ?? null) : null;
