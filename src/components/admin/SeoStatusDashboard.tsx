import { useEffect, useMemo, useRef, useState } from "react";
import {
  askPage,
  crawlPaths,
  parseRobots,
  type CheckState,
  type RouteCheck,
} from "@/lib/admin/seo-crawl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/control/confirm-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from "lucide-react";

/** Sitemap hosts that are this site; their URLs are fetched as same-origin paths. */
const SITE_HOSTS = new Set([
  "myhealthcheckup.co.uk",
  "www.myhealthcheckup.co.uk",
]);

/** Why a file could not be read, never the page that came in its place. */
const unread = (file: string, status: number): string =>
  status === 0
    ? `${file} could not be read: no answer came. Check your connection.`
    : `${file} could not be read: the site answered ${status}.`;

async function fetchText(
  url: string,
): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: "" };
  }
}

function parseSitemap(xml: string): string[] {
  const out: string[] = [];
  const re = /<loc>([^<]+)<\/loc>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(m[1].trim());
  return out;
}

const StatusIcon = ({ state }: { state: CheckState }) => {
  if (state === "ok")
    return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (state === "fail") return <XCircle className="h-4 w-4 text-red-600" />;
  if (state === "warn")
    return <AlertTriangle className="h-4 w-4 text-amber-600" />;
  return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
};

/** What the icon says, for a reader who cannot see it. */
const STATE_TEXT: Record<CheckState, string> = {
  ok: "Fine",
  fail: "Failed",
  warn: "Needs a look",
  pending: "Not checked yet",
};

export function SeoStatusDashboard() {
  const [sitemapUrls, setSitemapUrls] = useState<string[] | null>(null);
  const [sitemapErr, setSitemapErr] = useState<string | null>(null);
  const [robotsText, setRobotsText] = useState<string | null>(null);
  const [robotsErr, setRobotsErr] = useState<string | null>(null);
  const [checks, setChecks] = useState<RouteCheck[]>([]);
  const [running, setRunning] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sm = await fetchText("/sitemap.xml");
      if (cancelled) return;
      setSitemapErr(null);
      const urls = sm.ok ? parseSitemap(sm.text) : [];
      // A failed read leaves no older list beside its error. An answer with no
      // address in it, such as a page in the file's place, is no sitemap.
      setSitemapUrls(urls.length > 0 ? urls : null);
      if (!sm.ok) setSitemapErr(unread("The sitemap", sm.status));
      else if (urls.length === 0)
        setSitemapErr("The sitemap answered, but it lists no page.");

      const rb = await fetchText("/robots.txt");
      if (cancelled) return;
      setRobotsErr(null);
      setRobotsText(rb.ok ? rb.text : null);
      if (!rb.ok) setRobotsErr(unread("robots.txt", rb.status));
    })();
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const sitemapPaths = useMemo(() => {
    if (!sitemapUrls) return null;
    return sitemapUrls.map((u) => {
      try {
        const parsed = new URL(u);
        // Always fetch relative to the current origin so the checks work on
        // apex, www and preview hosts without widening connect-src.
        if (
          SITE_HOSTS.has(parsed.hostname) ||
          parsed.origin === window.location.origin
        )
          return `${parsed.pathname}${parsed.search}` || "/";
      } catch {
        // not an absolute URL, keep as-is
      }
      return u;
    });
  }, [sitemapUrls]);

  const robots = useMemo(
    () => (robotsText ? parseRobots(robotsText) : null),
    [robotsText],
  );

  // Leaving the section stops the check: no more pages are requested, the
  // ones on their way are dropped, and nothing is written to a screen that is
  // gone.
  const crawl = useRef<AbortController | null>(null);
  useEffect(() => () => crawl.current?.abort(), []);

  const runCrawlChecks = async () => {
    if (!sitemapPaths || sitemapPaths.length === 0) return;
    crawl.current?.abort();
    const { signal } = (crawl.current = new AbortController());
    setRunning(true);
    const final = await crawlPaths(
      sitemapPaths,
      (path) => askPage(path, signal),
      (progress) => {
        if (!signal.aborted) setChecks(progress);
      },
      { shouldStop: () => signal.aborted },
    );
    if (signal.aborted) return;
    setChecks(final);
    setRunning(false);
  };

  const failedCount = checks.filter((c) => c.status === "fail").length;
  const okCount = checks.filter((c) => c.status === "ok").length;
  const warned = checks.filter((c) => c.status === "warn");
  const noAnswerCount = warned.filter((c) => !c.httpStatus).length;
  const movedCount = warned.filter((c) => c.moved).length;
  const degradedCount = warned.length - noAnswerCount - movedCount;
  // Set after the first render: the server does not know the address.
  const [host, setHost] = useState("");
  useEffect(() => setHost(window.location.origin), []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setNonce((n) => n + 1)}
        >
          <RefreshCw className="h-4 w-4 mr-2" /> Reload
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StatusIcon
                state={sitemapErr ? "fail" : sitemapPaths ? "ok" : "pending"}
              />
              sitemap.xml
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {sitemapErr && (
              <p role="alert" className="text-red-600">
                {sitemapErr}
              </p>
            )}
            {sitemapPaths && (
              <>
                <p>
                  <strong>{sitemapPaths.length}</strong> URLs published to{" "}
                  <code>/sitemap.xml</code>.
                </p>
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">
                    Show all entries
                  </summary>
                  <ul className="mt-2 max-h-64 overflow-auto font-mono space-y-0.5">
                    {sitemapPaths.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StatusIcon
                state={robotsErr ? "fail" : robots ? "ok" : "pending"}
              />
              robots.txt
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {robotsErr && (
              <p role="alert" className="text-red-600">
                {robotsErr}
              </p>
            )}
            {robots && (
              <>
                <p>
                  <strong>{robots.groups.length}</strong> user-agent groups ·{" "}
                  {robots.sitemap ? (
                    <>
                      sitemap: <code>{robots.sitemap}</code>
                    </>
                  ) : (
                    <span className="text-amber-600">
                      no Sitemap: directive
                    </span>
                  )}
                </p>
                <div className="space-y-2 max-h-64 overflow-auto">
                  {robots.groups.map((g, i) => (
                    <div
                      key={i}
                      className="border rounded p-2 text-xs font-mono"
                    >
                      {g.agents.map((agent) => (
                        <div key={agent} className="font-semibold">
                          User-agent: {agent}
                        </div>
                      ))}
                      {g.disallow.map((d, k) => (
                        <div key={`d${k}`}>Disallow: {d || "(empty)"}</div>
                      ))}
                      {g.allow.map((a, k) => (
                        <div key={`a${k}`}>Allow: {a}</div>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-3">
            <span>Live crawlability check</span>
            <div className="flex flex-wrap items-center gap-2">
              {checks.length > 0 && (
                <>
                  <Badge variant="secondary">{okCount} OK</Badge>
                  <Badge variant={failedCount ? "destructive" : "secondary"}>
                    {failedCount} failed
                  </Badge>
                  {degradedCount > 0 && (
                    <Badge variant="destructive">
                      {degradedCount} opened without data
                    </Badge>
                  )}
                  {movedCount > 0 && (
                    <Badge variant="destructive">
                      {movedCount} moved to another address
                    </Badge>
                  )}
                  {noAnswerCount > 0 && (
                    <Badge variant="destructive">
                      {noAnswerCount} gave no answer
                    </Badge>
                  )}
                </>
              )}
              <ConfirmButton
                size="sm"
                pending={running}
                disabled={!sitemapPaths}
                title={`Open all ${sitemapPaths?.length ?? 0} pages?`}
                description="Your browser opens every page in the sitemap, six at a time, and notes the answer. It takes a few minutes and stops if you leave this tab. It changes nothing."
                confirmLabel="Check pages"
                onConfirm={() => void runCrawlChecks()}
              >
                {running
                  ? `${checks.filter((c) => c.status !== "pending").length} of ${checks.length} checked`
                  : `Check all ${sitemapPaths?.length ?? ""} pages`}
              </ConfirmButton>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">
            Opens every page in the sitemap from your browser and reports its
            HTTP status. A search engine may get a different page.
            {host && (
              <>
                {" "}
                The pages are opened on <code>{host}</code>.
              </>
            )}
          </p>
          {checks.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">
              No page has been checked in this visit.
            </p>
          ) : (
            <div className="max-h-[480px] overflow-auto border rounded">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr className="text-left">
                    <th className="p-2 w-8">
                      <span className="sr-only">Result</span>
                    </th>
                    <th className="p-2">Path</th>
                    <th className="p-2 w-20">Status</th>
                    <th className="p-2">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {checks.map((c) => (
                    <tr key={c.path} className="border-t">
                      <td className="p-2">
                        <StatusIcon state={c.status} />
                        <span className="sr-only">{STATE_TEXT[c.status]}</span>
                      </td>
                      <td className="p-2 font-mono">{c.path}</td>
                      <td className="p-2 font-mono">{c.httpStatus ?? "–"}</td>
                      <td className="p-2 text-muted-foreground truncate max-w-[280px]">
                        {c.note ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
