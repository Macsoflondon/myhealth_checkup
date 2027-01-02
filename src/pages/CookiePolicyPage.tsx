import { useState } from "react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { Button } from "@/components/ui/button";
import {
  CompanyDetails,
  POLICY_LINK,
  PolicyDates,
  PolicySection,
  SupportEmail,
} from "@/components/compliance/policy-parts";
import { mayLoadThirdPartyScript, openCookieSettings } from "@/lib/consent";
import {
  STORED_ITEMS,
  type StorageCategory,
  type StoredItem,
} from "@/lib/legal/browser-storage";
import { Link } from "@/lib/router-compat";

const CATEGORIES: readonly {
  id: StorageCategory;
  title: string;
  intro: string;
}[] = [
  {
    id: "necessary",
    title: "Strictly necessary",
    intro:
      "The website needs these to load, to stay secure or to keep you signed in. The law does not require your consent for them.",
  },
  {
    id: "asked-for",
    title: "Stored because you asked",
    intro:
      "These hold something you chose to keep, such as a comparison list. They are stored only when you use that feature. Clear them in your browser to remove them.",
  },
  {
    id: "analytics",
    title: "Statistics",
    intro:
      "These help us see how the website is used. They are stored only after you accept statistics in the cookie banner.",
  },
];

const ItemList = ({ items }: { items: readonly StoredItem[] }) => (
  <ul className="space-y-3">
    {items.map(({ name, kind, setBy, purpose, lasts }) => (
      <li key={name} className="rounded-lg border border-brand-navy/15 p-4">
        <p className="wrap-anywhere font-mono text-sm font-semibold">{name}</p>
        <p className="mt-1 text-sm">{purpose}</p>
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-medium">Type</dt>
            <dd>{kind}</dd>
          </div>
          <div>
            <dt className="font-medium">Set by</dt>
            <dd>{setBy}</dd>
          </div>
          <div>
            <dt className="font-medium">How long it lasts</dt>
            <dd>{lasts}</dd>
          </div>
        </dl>
      </li>
    ))}
  </ul>
);

const CookieSettings = () => {
  const [status, setStatus] = useState<
    "idle" | "opening" | "failed" | "signed-in"
  >("idle");
  return (
    <div className="space-y-3">
      <Button
        disabled={status === "opening"}
        onClick={() => {
          // The banner never loads while a session is stored in this browser.
          if (!mayLoadThirdPartyScript(window.location.pathname)) {
            setStatus("signed-in");
            return;
          }
          setStatus("opening");
          void openCookieSettings().then((opened) =>
            setStatus(opened ? "idle" : "failed"),
          );
        }}
      >
        Change my cookie choice
      </Button>
      {status === "signed-in" && (
        <p role="alert" className="text-sm font-medium">
          We do not load the cookie banner while you are signed in. Sign out to
          change your choice.
        </p>
      )}
      {status === "failed" && (
        <p role="alert" className="text-sm font-medium">
          The cookie settings did not open. If you never accepted statistics, we
          store none. To remove anything stored earlier, clear this website’s
          data in your browser.
        </p>
      )}
    </div>
  );
};

const CookiePolicyPage = () => (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Cookie policy"
        subtitle="What this website stores in your browser, why, and how to change your choice."
      />
      <div className="mx-auto max-w-4xl space-y-8 p-6">
        <PolicyDates id="cookies" />
        <CompanyDetails />

        <PolicySection title="What this policy covers">
          <p>
            A cookie is a small text file that a website stores in your browser.
            Websites can also use your browser’s local storage, which stays
            until it is cleared, and session storage, which ends when you close
            the tab. The same law covers all three: the Privacy and Electronic
            Communications Regulations (PECR).
          </p>
          <p>
            We store something that is not strictly necessary only when you ask
            for the feature that needs it, or when you accept it in the cookie
            banner. Using the website is not consent.
          </p>
        </PolicySection>

        {CATEGORIES.map(({ id, title, intro }) => (
          <PolicySection key={id} title={title}>
            <p>{intro}</p>
            <ItemList
              items={STORED_ITEMS.filter(({ category }) => category === id)}
            />
          </PolicySection>
        ))}

        <PolicySection title="What we do not use">
          <p>
            We set no advertising cookies, and the website loads no advertising,
            social media, payment or live chat scripts. Links to our social
            media pages are plain links.
          </p>
        </PolicySection>

        <PolicySection title="Counting visits without cookies">
          <p>
            Lovable, which hosts the website, counts visits: the pages visited,
            where visitors came from, country, browser, device type, time on
            page, page speed and errors. This uses no cookies, stores nothing in
            your browser and does not identify you. It counts every visit,
            whatever you choose in the cookie banner. Clicks and other actions
            are recorded only after you accept statistics. If your browser sends
            a Global Privacy Control signal, Lovable never records them.
          </p>
          <p>
            <a
              href="https://lovable.dev/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className={POLICY_LINK}
            >
              Lovable’s privacy policy
            </a>{" "}
            explains how it handles this data.
          </p>
        </PolicySection>

        <PolicySection title="Change or withdraw your choice">
          <p>You can change your answer at any time.</p>
          <CookieSettings />
          <p>
            You can also block or delete cookies and stored data in your
            browser’s settings. If you block the strictly necessary ones, parts
            of the website may not work.
          </p>
        </PolicySection>

        <PolicySection title="Questions">
          <p>
            Email <SupportEmail />. Our{" "}
            <Link to="/privacy-policy" className={POLICY_LINK}>
              privacy policy
            </Link>{" "}
            explains how we use personal data and your rights.
          </p>
        </PolicySection>
      </div>
    </main>
    <Footer />
  </div>
);

export default CookiePolicyPage;
