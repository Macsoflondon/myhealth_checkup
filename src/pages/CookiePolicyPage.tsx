import { useState } from "react";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageBanner from "@/components/sections/PageBanner";
import { BROWSER_STORAGE } from "@/data/browser-storage";
import { COOKIEBOT, IMAGE_SOURCES } from "@/lib/security-headers";
import { hasStoredSession } from "@/lib/stored-session";

/** Cookiebot CMP API, present on window once uc.js has loaded. */
interface CookiebotApi {
  /** Reopen the consent banner so the visitor can change or withdraw consent. */
  renew: () => void;
}

const getCookiebot = (): CookiebotApi | undefined =>
  (window as Window & { Cookiebot?: CookiebotApi }).Cookiebot;

const hostsOf = (sources: readonly string[]): string[] => [
  ...new Set(sources.map((source) => new URL(source).hostname)),
];

/** Where the security policy lets a page load a picture from, besides us. */
const PICTURE_HOSTS = hostsOf(IMAGE_SOURCES).filter(
  (host) => !host.endsWith(".supabase.co"),
);

const CookiePolicyPage = () => {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet></Helmet>
      <Header />
      <main className="flex-grow bg-white">
        <PageBanner
          title="Cookie policy"
          subtitle="This Cookie policy explains how YOURHEALTH CHECKUP LTD uses cookies and similar technologies."
        />

        <div className="container mx-auto px-4 py-12">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-8">
              <p className="text-sm text-muted-foreground">
                Effective Date: 01/08/2025
                <br />
                Last updated: 1 January 2027
              </p>
              <div className="bg-blue-50 p-4 rounded-lg mt-4 text-left max-w-md mx-auto">
                <p className="text-sm text-brand-navy">
                  <strong>Company:</strong> YOURHEALTH CHECKUP LTD (trading as
                  YourHealth Checkup)
                  <br />
                  <strong>Company Registration Number:</strong> 16589056
                  <br />
                  <strong>Website:</strong> myhealthcheckup.co.uk
                </p>
              </div>
            </div>

            <Card className="mb-8">
              <CardHeader>
                <CardTitle>What are cookies?</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-4">
                  Cookies are small text files that a website keeps on your
                  device. Your browser can also keep small records for a
                  website, called local storage and session storage. This page
                  lists both.
                </p>
                <p className="text-sm text-muted-foreground">
                  A cookie banner asks for your choice on your first visit. If
                  you do not answer it, we treat that as a no. Some items below
                  do not wait for your answer, and we say which.
                </p>
              </CardContent>
            </Card>

            <Card className="mb-8">
              <CardHeader>
                <CardTitle>What we keep on your device</CardTitle>
              </CardHeader>
              <CardContent className="space-y-8">
                {BROWSER_STORAGE.map((group) => (
                  <section key={group.title}>
                    <h3 className="font-semibold mb-2">{group.title}</h3>
                    <p className="text-sm text-muted-foreground mb-3">
                      {group.intro}
                    </p>
                    <ul className="space-y-3 text-sm">
                      {group.items.map((item) => (
                        <li
                          key={item.name}
                          className="border-l-4 border-brand-turquoise pl-4"
                        >
                          <code
                            className="font-semibold wrap-anywhere"
                            data-no-translate="true"
                          >
                            {item.name}
                          </code>{" "}
                          ({item.kind.toLowerCase()})<p>{item.purpose}</p>
                          <p className="text-muted-foreground">
                            Set: {item.when.charAt(0).toLowerCase()}
                            {item.when.slice(1)}.
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </CardContent>
            </Card>

            <Card className="mb-8">
              <CardHeader>
                <CardTitle>How long they stay</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  <strong>Session storage:</strong> your browser deletes it when
                  you close the tab.
                </p>
                <p>
                  <strong>Local storage:</strong> it has no end date. It stays
                  until this website removes it or you clear it in your browser.
                </p>
              </CardContent>
            </Card>

            <Card className="mb-8">
              <CardHeader>
                <CardTitle>Managing your cookie preferences</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-4">
                  You can change your choice here or in your browser:
                </p>
                <div className="space-y-4">
                  <div className="bg-primary/5 p-4 rounded-lg">
                    <h4 className="font-semibold mb-2">Our cookie settings</h4>
                    <p className="text-sm text-muted-foreground mb-3">
                      Open the cookie banner again to change or withdraw your
                      choice.
                    </p>
                    <Button
                      onClick={() => {
                        // Reopen the Cookiebot banner so the visitor can
                        // change or withdraw consent.
                        const cookiebot = getCookiebot();
                        if (cookiebot) {
                          setProblem(null);
                          cookiebot.renew();
                          return;
                        }
                        // The banner never loads while someone is signed in.
                        setProblem(
                          hasStoredSession()
                            ? "We load no cookie banner and no optional cookies while you are signed in. Sign out to change your choices."
                            : "Your cookie settings did not load. Reload the page and try again.",
                        );
                      }}
                    >
                      Manage Cookie Preferences
                    </Button>
                    {problem && (
                      <p role="alert" className="mt-3 text-sm">
                        {problem}
                      </p>
                    )}
                  </div>
                  <div>
                    <h4 className="font-semibold mb-2">Browser settings</h4>
                    <p className="text-sm text-muted-foreground">
                      You can clear cookies and site data in your browser's
                      settings. You then lose what this website kept for you,
                      such as the tests you picked to compare.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="mb-8">
              <CardHeader>
                <CardTitle>Other companies</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <p>
                  <strong>Cookiebot</strong> runs our cookie banner and keeps
                  your answer. Your browser loads the banner from{" "}
                  <span data-no-translate="true">
                    {hostsOf(COOKIEBOT).join(" and ")}
                  </span>
                  . We do not load it while you are signed in.
                </p>
                <p>
                  <strong>Lovable</strong> hosts this website. It adds a script
                  of its own to each page, and we cannot take it out.
                </p>
                <p>
                  <strong>Pictures:</strong> some pictures come straight from a
                  provider's website or from a picture service. Your browser
                  then sends that company your IP address, as it does for any
                  website. A page can load pictures from these addresses:
                </p>
                <ul
                  className="list-disc pl-5 space-y-1 wrap-anywhere"
                  data-no-translate="true"
                >
                  {PICTURE_HOSTS.map((host) => (
                    <li key={host}>{host}</li>
                  ))}
                </ul>
                <p>
                  We load no advertising, social media or analytics code from
                  another company.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Contact us</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-4">
                  If you have questions about our cookie policy, please contact
                  us:
                </p>
                <div className="bg-muted p-4 rounded-lg">
                  <p className="wrap-anywhere">
                    <strong>Email:</strong> support@myhealthcheckup.co.uk
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default CookiePolicyPage;
