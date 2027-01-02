// What the site says about commission must match the codes its booking links
// carry. Until 02/01/2027 thirteen places said that we earn commission or have
// affiliate relationships while no provider had a code and none paid us.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AFFILIATE_PROVIDERS,
  type AffiliateProviderConfig,
} from "@/lib/affiliate/affiliate-config";
import { buildAffiliateUrl } from "@/lib/affiliate/affiliate-tracking";
import {
  commissionCopy,
  commissionProviderIds,
  withCommissionLine,
} from "@/lib/affiliate/commission-disclosure";

const nothing = vi.hoisted(() => () => null);
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("react-helmet-async", () => ({ Helmet: nothing }));
vi.mock("@/components/layout/Header", () => ({ default: nothing }));
vi.mock("@/components/layout/Footer", () => ({ default: nothing }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: nothing }));
// The Partners page shows each provider's entries from the accreditation
// record, which it reads from the database.
vi.mock("@/components/providers/AccreditationBadges", () => ({
  AccreditationChips: nothing,
}));

const ROOT = process.cwd();
const NONE_TODAY = "No provider pays us commission today";

/** The live settings with a referral code added for Lola Health. */
const WITH_CODE: Readonly<Record<string, AffiliateProviderConfig>> = {
  ...AFFILIATE_PROVIDERS,
  "lola-health": {
    hosts: ["lolahealth.com"],
    subIdParam: null,
    referral: {
      network: "test",
      link: "https://example.test",
      discountCode: "test",
      param: "ref",
      value: "test",
    },
  },
};

function files(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory())
        return /^(__tests__|_vendor|testing)$/.test(entry.name)
          ? []
          : files(path);
      return /\.(tsx?|json|txt)$/.test(entry.name) &&
        !/\.(test|spec)\./.test(entry.name)
        ? [path]
        : [];
    },
  );
}

/** Wording that says, or takes for granted, that providers pay us now. */
const CLAIM =
  /\bearn(?:s|ed|ing)?\s+(?:us\s+)?(?:an?\s+)?(?:commission|revenue|money)|(?<!whether (?:any )?)\bproviders?\s+pays?\s+us\b(?!,)|how we (?:are paid|fund)|(?:service|platform|site) is funded|(?:commission|affiliate) (?:helps|supports|funds)|(?:our|operate|have|all|some|and) (?:affiliate|referral|commercial)(?: and (?:affiliate|referral))? (?:relationships?|partners?)|referral partners|pays? us (?:an? )?commission when/i;

describe("commission statements", () => {
  it("only the shared module says whether a provider pays us", () => {
    const pages = [
      ...files("src"),
      ...files("public"),
      ...files("supabase/functions"),
    ].filter(
      (file) =>
        // The one place that may say it, and the generated llms.txt line,
        // which has its own test below.
        file !== "src/lib/affiliate/commission-disclosure.ts",
    );
    expect(pages.length).toBeGreaterThan(500);
    const found = pages.flatMap((file) => {
      // One line, so a sentence that wraps in the source is still found.
      const text = readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .filter(
          (line) => !/^\s*(?:\/\/|\*|\/\*|Editorial independence:)/.test(line),
        )
        .join(" ")
        .replace(/\s+/g, " ");
      const claim = CLAIM.exec(text);
      return claim ? [`${relative("", file)}: ${claim[0]}`] : [];
    });
    expect(found).toEqual([]);
  });

  it("recognises the wording that was removed", () => {
    for (const old of [
      "We may earn a commission if you book through this link.",
      "We operate affiliate and referral relationships with some listed providers.",
      "That is how a free comparison service is funded.",
      "Some providers pay us a commission when you book",
      "Some booking links on our site earn us a commission",
      "How we earn revenue and maintain editorial independence.",
      "how we fund our platform",
      "how we are paid",
      "all commercial and affiliate relationships with partner laboratories",
      "where you interact with our referral partners",
      "earns money when visitors click through",
    ])
      expect(old).toMatch(CLAIM);
  });

  it("names a provider exactly when its links carry a code", () => {
    const href = (id: string, config: typeof WITH_CODE) =>
      `https://${config[id]?.hosts[0]}/test`;
    for (const config of [AFFILIATE_PROVIDERS, WITH_CODE]) {
      const coded = Object.keys(config).filter(
        (id) =>
          buildAffiliateUrl(href(id, config), id, "click", config) !==
          href(id, config),
      );
      expect(commissionProviderIds(config)).toEqual(coded);
    }
    const before = JSON.stringify(commissionCopy({}));
    expect(before).toContain(NONE_TODAY);
    expect(before).not.toMatch(CLAIM_TODAY);
    const after = JSON.stringify(commissionCopy(WITH_CODE));
    expect(after).toContain(
      "We may earn commission when you book with Lola Health",
    );
    expect(after).not.toContain("No provider pays us");
  });

  it("keeps llms.txt on the same wording", async () => {
    const llms = readFileSync(join(ROOT, "src/discovery/llms.txt"), "utf8");
    expect(llms).toBe(withCommissionLine(llms));
    expect(llms).toContain(commissionCopy().statement);

    // The /llms.txt route works the line out again, so a file left behind
    // by a new referral code still answers with the right one.
    const stale = llms.replace(
      /^Editorial independence:.*$/m,
      "Editorial independence: out of date.",
    );
    expect(stale).not.toBe(llms);
    expect(withCommissionLine(stale)).toBe(llms);
    expect(
      readFileSync(join(ROOT, "src/routes/llms[.]txt.ts"), "utf8"),
    ).toContain("withCommissionLine(file)");
  });
});

const CLAIM_TODAY = /we (?:may )?earn|we are owed|affiliate network/i;

describe("the pages follow the link settings", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/affiliate/affiliate-config");
    vi.resetModules();
  });

  async function texts(config: typeof WITH_CODE) {
    vi.resetModules();
    vi.doMock("@/lib/affiliate/affiliate-config", async (original) => ({
      ...(await original<object>()),
      AFFILIATE_PROVIDERS: config,
    }));
    const modules = await Promise.all([
      import("@/components/compliance/HowWeRank"),
      import("@/components/compliance/AffiliateDisclosure"),
      import("@/components/compliance/FairTradingPolicy"),
      import("@/pages/AboutUsPage"),
      import("@/pages/PartnersPage"),
      import("@/components/sections/DecisionInfrastructureSection"),
    ]);
    const { AffiliateCommissionNote } =
      await import("@/components/compliance/AffiliateCommissionNote");
    const { ASSISTANT_INSTRUCTIONS, ASSISTANT_PROMPT_VERSION } =
      await import("@/lib/assistant/assistant-prompt");
    const pages = [
      ...modules.map((module) => module.default),
      AffiliateCommissionNote,
    ].map((Page) => {
      const { container, unmount } = render(<Page />);
      const text = container.textContent ?? "";
      unmount();
      return text;
    });
    return {
      all: [...pages, ASSISTANT_INSTRUCTIONS],
      ASSISTANT_PROMPT_VERSION,
    };
  }

  it("says nobody pays us while no provider has a code, and names the provider once one has", async () => {
    const without = await texts({
      medichecks: { hosts: ["medichecks.com"], subIdParam: null },
    });
    for (const text of without.all) {
      expect(text).toContain(NONE_TODAY);
      expect(text).not.toMatch(CLAIM_TODAY);
    }
    const withCode = await texts(WITH_CODE);
    for (const text of withCode.all) {
      expect(text).not.toContain("No provider pays us");
      expect(text).toContain("when you book with Lola Health");
    }
    // A stored prompt version is never overwritten.
    expect(withCode.ASSISTANT_PROMPT_VERSION).not.toBe(
      without.ASSISTANT_PROMPT_VERSION,
    );
  }, 30_000);
});
