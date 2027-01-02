/**
 * AI OS plugin catalogue for Crux Control.
 *
 * Definitions only, with no imports and no runtime APIs, so the os-plugins edge
 * function (Deno) and the dashboard (Vite) load the same definitions.
 * Adding a plugin: add an entry here, an adapter in
 * supabase/functions/os-plugins/adapters/, and register the adapter in
 * supabase/functions/os-plugins/adapters/index.ts.
 */

export type OsPluginCategory = "clicks" | "traffic" | "revenue" | "platform";

/**
 * native: data the platform records itself (no credentials, always live).
 * sync: pulled from a third-party API by the hourly os-plugins sync.
 * service: called on demand (the AI briefing).
 */
export type OsPluginKind = "native" | "sync" | "service";

export type OsPluginSecret = {
  /** Edge function environment variable name, also the Vault key. */
  key: string;
  label: string;
  help: string;
  /** Multi-line value such as a service account JSON key. */
  multiline?: boolean;
  /**
   * Vault namespace when several plugins share one credential, e.g. the
   * Google service account used by both GA4 and Search Console. Defaults to
   * the plugin id.
   */
  scope?: string;
};

export type OsPluginSecretGroup = {
  label: string;
  secrets: OsPluginSecret[];
};

export type OsPluginConfigField = {
  key: string;
  label: string;
  help: string;
  /** text: one string. list: comma-separated strings. map: "key=value" lines. */
  type: "text" | "list" | "map";
  required?: boolean;
  placeholder?: string;
  /** Checks one list item. Returns what is wrong in one sentence, or null. */
  checkItem?: (item: string) => string | null;
};

const SITE_HOST = "myhealthcheckup.co.uk";

/**
 * Why site status may not ask for an address, or null. The check runs inside
 * the backend and reports what it finds, so it may only look at our own site:
 * otherwise a stolen admin session could use it to probe other hosts.
 */
export function siteAddressProblem(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return `"${address}" is not a full web address. Use the form https://${SITE_HOST}/.`;
  }
  const host = url.hostname.replace(/\.$/, "");
  const ours = host === SITE_HOST || host.endsWith(`.${SITE_HOST}`);
  if (
    url.protocol !== "https:" ||
    !ours ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  )
    return `"${address}" cannot be checked. Use an https address on ${SITE_HOST}.`;
  return null;
}

export type OsPluginDefinition = {
  id: string;
  name: string;
  category: OsPluginCategory;
  kind: OsPluginKind;
  summary: string;
  /** Any one complete group is enough. Empty for plugins with no credentials. */
  secretGroups: OsPluginSecretGroup[];
  config: OsPluginConfigField[];
  defaultConfig: Record<string, unknown>;
  /** Snapshot datasets the sync writes to os_plugin_snapshots. */
  datasets: string[];
  docsUrl: string | null;
  limitations: string[];
  privacy: string;
};

const GOOGLE_SERVICE_ACCOUNT: OsPluginSecret = {
  key: "GOOGLE_SERVICE_ACCOUNT_JSON",
  label: "Google service account key (JSON)",
  help: "Create a service account in Google Cloud, download its JSON key and paste the whole file. Grant the account read access in GA4 (Property access management, Viewer) and in Search Console (Users and permissions, Restricted).",
  multiline: true,
  scope: "google",
};

export const OS_PLUGINS: readonly OsPluginDefinition[] = [
  {
    id: "provider_clicks",
    name: "Provider clicks",
    category: "clicks",
    kind: "native",
    summary:
      "Every click from a YourHealth Checkup page to a provider's site, logged by /api/public/affiliate-click.",
    secretGroups: [],
    config: [],
    defaultConfig: {},
    datasets: [],
    docsUrl: null,
    limitations: [
      "Clicks from automation browsers, crawlers, other websites, one address clicking fast and page sweeps are counted but kept out of qualified clicks.",
      "A click shows intent to visit a provider. It does not confirm a booking.",
    ],
    privacy:
      "Stores the provider, test, page path, placement and time, and a label on automated clicks. No IP address, user agent or account id. To limit abuse, a keyed hash of the address is counted apart from the click and deleted once it is an hour old.",
  },
  {
    id: "conversion_import",
    name: "Conversion import",
    category: "revenue",
    kind: "native",
    summary: "Affiliate conversions uploaded as CSV in Affiliate imports.",
    secretGroups: [],
    config: [],
    defaultConfig: {},
    datasets: [],
    docsUrl: "/control/affiliate",
    limitations: [
      "Revenue appears only after someone imports the network's report.",
    ],
    privacy: "Stores network references and amounts. No customer details.",
  },
  {
    id: "site_status",
    name: "Site status",
    category: "platform",
    kind: "sync",
    summary: "Checks each hour that the public site answers, and how fast.",
    secretGroups: [],
    config: [
      {
        key: "urls",
        label: "Addresses to check",
        help: "Comma-separated full URLs on myhealthcheckup.co.uk, each starting with https://.",
        type: "list",
        required: true,
        placeholder: "https://www.myhealthcheckup.co.uk/",
        checkItem: siteAddressProblem,
      },
    ],
    defaultConfig: {
      urls: [
        "https://www.myhealthcheckup.co.uk/",
        "https://myhealthcheckup.co.uk/",
      ],
    },
    datasets: ["checks"],
    docsUrl: null,
    limitations: [
      "Checks run from Supabase's network, so they confirm the site is reachable from the internet, not from every region.",
    ],
    privacy: "Sends one anonymous request per address.",
  },
  {
    id: "ga4",
    name: "Google Analytics 4",
    category: "traffic",
    kind: "sync",
    summary:
      "Sessions, users, key events, top pages, channels and outbound link clicks from the GA4 Data API.",
    secretGroups: [
      { label: "Google service account", secrets: [GOOGLE_SERVICE_ACCOUNT] },
    ],
    config: [
      {
        key: "property_id",
        label: "GA4 property ID",
        help: "Numbers only. GA4 Admin, Property settings.",
        type: "text",
        required: true,
        placeholder: "123456789",
      },
    ],
    defaultConfig: {},
    datasets: ["daily", "top_pages", "channels", "outbound_clicks"],
    docsUrl:
      "https://developers.google.com/analytics/devguides/reporting/data/v1",
    limitations: [
      "The site does not load a GA4 tag. Until one is added, GA4 has no visits to show.",
      "GA4 only records visitors who accept analytics cookies, so it undercounts compared with first-party clicks.",
      "The sync reads complete days up to yesterday. Today's figures appear tomorrow.",
      "Outbound clicks need GA4 enhanced measurement turned on.",
    ],
    privacy:
      "Reads aggregated reports only. No visitor-level data leaves Google.",
  },
  {
    id: "search_console",
    name: "Google Search Console",
    category: "traffic",
    kind: "sync",
    summary:
      "Search clicks, impressions, click-through rate and position, with top queries and pages.",
    secretGroups: [
      {
        label:
          "Lovable connector (the sitemap resubmission job already uses it)",
        secrets: [
          {
            key: "LOVABLE_API_KEY",
            label: "Lovable API key",
            help: "Set by Lovable for edge functions. Paste it here only if the sync reports it missing.",
          },
          {
            key: "GOOGLE_SEARCH_CONSOLE_API_KEY",
            label: "Search Console connection key",
            help: "The connection key of the Google Search Console connector in Lovable.",
          },
        ],
      },
      { label: "Google service account", secrets: [GOOGLE_SERVICE_ACCOUNT] },
    ],
    config: [
      {
        key: "site_url",
        label: "Search Console property",
        help: "Exactly as Search Console lists it, e.g. https://myhealthcheckup.co.uk/ or sc-domain:myhealthcheckup.co.uk.",
        type: "text",
        required: true,
        placeholder: "https://myhealthcheckup.co.uk/",
      },
    ],
    // The site redirects www to the apex, and the connected Google account
    // has access to the apex URL-prefix property (checked 9 Oct 2026).
    defaultConfig: { site_url: "https://myhealthcheckup.co.uk/" },
    datasets: ["daily", "top_queries", "top_pages"],
    docsUrl:
      "https://developers.google.com/webmaster-tools/v1/searchanalytics/query",
    limitations: [
      "Google publishes Search Console data two to three days late.",
      "Google withholds rare queries for privacy, so query totals sum to less than the daily totals.",
    ],
    privacy: "Reads aggregated search data only.",
  },
  {
    id: "ai_briefing",
    name: "AI briefing (Claude)",
    category: "platform",
    kind: "service",
    summary:
      "Writes a short summary of the dashboard's figures when you ask for one. Every number it states must match a figure on the dashboard, or the dashboard drops that line.",
    secretGroups: [
      {
        label: "Lovable AI",
        secrets: [
          {
            key: "LOVABLE_API_KEY",
            label: "Lovable API key",
            help: "Lovable sets this for the project, so there is nothing to add. Briefings use the workspace's AI credits.",
          },
        ],
      },
      {
        label: "Your own Anthropic account",
        secrets: [
          {
            key: "ANTHROPIC_API_KEY",
            label: "Anthropic API key",
            help: "Optional. console.anthropic.com, API keys. When it is set, briefings are billed to that account in place of Lovable.",
          },
        ],
      },
    ],
    config: [],
    defaultConfig: {},
    datasets: [],
    docsUrl: "https://docs.claude.com/en/api/overview",
    limitations: [
      "A briefing is written only when you ask for one, and is shown for 6 hours. Without one the Command centre shows rule-based insights.",
    ],
    privacy:
      "Sends aggregated dashboard figures only. No visitor or customer data.",
  },
];

export function getOsPlugin(id: string): OsPluginDefinition | undefined {
  return OS_PLUGINS.find((p) => p.id === id);
}

/** Vault namespace for a secret: its shared scope, or the plugin id. */
export function secretScope(
  plugin: OsPluginDefinition,
  secret: OsPluginSecret,
): string {
  return secret.scope ?? plugin.id;
}
