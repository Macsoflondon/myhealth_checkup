import type { SocReversibleAction } from "@/api/supabase/socIncidents.api";

interface SocPlaybookAction {
  key: SocReversibleAction;
  label: string;
  destructive?: boolean;
  description: string;
}

export interface SocPlaybook {
  source: string;
  title: string;
  steps: string[];
  actions: SocPlaybookAction[];
}

// Static, hand-curated playbooks. All actions are reversible or idempotent.
const socPlaybooks: Record<string, SocPlaybook> = {
  "protected-call": {
    source: "protected-call",
    title: "Denied protected call playbook",
    steps: [
      "Confirm the caller is not a legitimate admin whose token expired.",
      "Check the function referenced — a spike on a single function usually means a client bug or automated probe.",
      "If the caller has an account, open the Audit console and look for recent changes to their role.",
      "An entity that starts with network: is a keyed reference, not an address. To block the caller, find its address in the Supabase edge logs for the same minute and add a Cloudflare rule.",
      "Resolve the incident with a note describing the caller, likely intent, and any external action taken.",
    ],
    actions: [],
  },
  "scraper-alert": {
    source: "scraper-alert",
    title: "Scraper alert playbook",
    steps: [
      "Open Price sync and scrapers and check the provider's last successful run.",
      "Read what kind of alert it is. A fall in the number of tests usually means the provider changed its site.",
      "Start a price sync by hand if the fault has passed. If not, the code that reads the provider's pages needs a change.",
      "Use the action below to acknowledge every open alert of this kind for this provider.",
    ],
    actions: [
      {
        key: "acknowledge_scraper_alerts_for_entity",
        label: "Acknowledge all matching scraper alerts",
        description:
          "Marks every open alert of this kind for this provider as acknowledged. You can undo it.",
      },
      {
        key: "reverse_acknowledge_scraper_alerts_for_entity",
        label: "Undo: reopen those alerts",
        destructive: true,
        description:
          "Reopens only the alerts that the last acknowledge action on this incident closed.",
      },
    ],
  },
  "operational-alert": {
    source: "operational-alert",
    title: "Operational alert playbook",
    steps: [
      "Check which part of the platform raised the alert. The incident names it.",
      "Check how many times it happened. A few often clear by themselves. Many need a closer look.",
      "If the underlying issue is fixed, mark all matching alerts resolved with the action below.",
    ],
    actions: [
      {
        key: "resolve_operational_alerts_for_entity",
        label: "Resolve all matching operational alerts",
        description:
          "Marks every open alert about this same thing as resolved. You can undo it.",
      },
      {
        key: "reverse_resolve_operational_alerts_for_entity",
        label: "Undo: reopen those alerts",
        destructive: true,
        description:
          "Reopens only the alerts that the last resolve action on this incident closed.",
      },
    ],
  },
  "edge-function": {
    source: "edge-function",
    title: "Edge function failure playbook",
    steps: [
      "Open System logs, or this function's log in Supabase, and find the failed calls.",
      "Look for a stack trace or 5xx response body — most failures cluster around a single cause.",
      "If it's a deploy regression, roll back the function; if it's a downstream dependency, mitigate at that layer.",
      "Resolve with a link to the fix commit or a note describing the mitigation.",
    ],
    actions: [],
  },
  cron: {
    source: "cron",
    title: "Cron failure playbook",
    steps: [
      "Open the Automation centre and read this job's last runs.",
      "Repeated failures on a single job usually mean the target function or SQL changed shape.",
      "Manually run the underlying function once to confirm the fix, then resolve.",
    ],
    actions: [],
  },
  csp: {
    source: "csp",
    title: "CSP violation playbook",
    steps: [
      "See which rule of the page security policy was broken. Many reports on one rule usually mean a script or a picture moved to another address.",
      "Compare against the current CSP header baseline in the security memory.",
      "Either whitelist the legitimate origin in CSP, or remove the offending third-party asset.",
      "Resolve with the diff to the CSP header if changed.",
    ],
    actions: [],
  },
  "security-scan": {
    source: "security-scan",
    title: "Security scan finding playbook",
    steps: [
      "Open the security scan snapshot from the timestamp in the incident.",
      "Triage each finding — the linter reports remediation guidance inline.",
      "Fix issues via migration and re-scan to confirm zero-out.",
    ],
    actions: [],
  },
};

export function playbookForSource(source: string): SocPlaybook {
  return (
    socPlaybooks[source] ?? {
      source,
      title: "Generic incident playbook",
      steps: [
        "Read what the incident is about and the signals behind it.",
        "Look for other recent signals from the same source.",
        "Resolve with a note describing the root cause and any mitigation.",
      ],
      actions: [],
    }
  );
}

/** The words of an action kept in an incident's history, or null. */
export const playbookActionLabel = (key: string): string | null =>
  Object.values(socPlaybooks)
    .flatMap((playbook) => playbook.actions)
    .find((action) => action.key === key)?.label ?? null;
