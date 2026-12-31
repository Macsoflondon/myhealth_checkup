// Brand typography is self-hosted via @fontsource and imported from
// src/styles.css, so the @font-face rules ship inside the one render-blocking
// stylesheet instead of a second CSS request.

// ported from main.tsx — i18next initialisation (module-scope, side-effect import)
import i18nInstance from "../i18n/config";
import { I18nextProvider } from "react-i18next";

import { lazy, useEffect, useState, Suspense } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  redirect,
  Scripts,
  useRouter,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { HelmetProvider } from "react-helmet-async";

import appCss from "../styles.css?url";
import montserrat400Url from "@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?url";
import { AuthProvider } from "@/context/AuthContext";
import { SessionSecurityProvider } from "@/components/security/SessionSecurityProvider";
import { ScrollToTop } from "@/components/common/ScrollToTop";
import FloatingNavDock from "@/components/common/FloatingNavDock";
import { GlobalHreflang } from "@/components/seo/GlobalHreflang";
import TestPageViewTracker from "@/components/analytics/TestPageViewTracker";
import GlobalPageBackground from "@/components/layout/GlobalPageBackground";
import { GlobalComparisonBar } from "@/components/compare/GlobalComparisonBar";
import {
  SiteAssistant,
  LAUNCHER_PAGE_CLEARANCE,
} from "@/components/assistant/site-assistant";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { rootIndexingMeta } from "@/lib/seo/route-head";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import {
  COOKIEBOT_SCRIPT_ID,
  leaveThirdPartyScriptsOnSignIn,
  loadCookiebotWhenIdle,
} from "@/lib/consent";
import { isAdminSurfacePath, isTrackingFreePath } from "@/lib/security-headers";
import { AutoReveal } from "@/components/common/AutoReveal";

// Code that is only needed after the page is interactive loads once the
// browser is idle, or at the first tap or key press, instead of in the entry
// script: both toast renderers and the page translator.
// The Radix renderer loses nothing before it mounts (useToast() keeps toasts
// in a module-level store). Sonner drops toasts fired before its Toaster
// mounts, so it mounts no later than the first interaction, and nothing in
// the entry script calls it at load.
const LazyToaster = lazy(() =>
  import("@/components/ui/toaster").then((m) => ({ default: m.Toaster })),
);
const LazySonner = lazy(() =>
  import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })),
);
const LazyAutoTranslatePage = lazy(() =>
  import("@/components/i18n/AutoTranslatePage").then((m) => ({
    default: m.AutoTranslatePage,
  })),
);

function useAfterInteractive(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const go = () => setReady(true);
    const idle =
      window.requestIdleCallback ??
      ((cb: () => void) => window.setTimeout(cb, 1500));
    const id = idle(go, { timeout: 4000 });
    const events = ["pointerdown", "keydown"] as const;
    for (const name of events)
      window.addEventListener(name, go, { once: true, passive: true });
    return () => {
      if (window.cancelIdleCallback && typeof id === "number")
        window.cancelIdleCallback(id);
      for (const name of events) window.removeEventListener(name, go);
    };
  }, []);
  return ready;
}

function DeferredAfterInteractive() {
  const ready = useAfterInteractive();
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <LazyToaster />
      <LazySonner />
      <LazyAutoTranslatePage />
    </Suspense>
  );
}

const ORG_JSONLD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://myhealthcheckup.co.uk/#organization",
      name: "YourHealth Checkup",
      url: "https://myhealthcheckup.co.uk/",
      logo: {
        "@type": "ImageObject",
        url: "https://myhealthcheckup.co.uk/og-image.png",
      },
      description:
        "UK private blood-test comparison platform. Compare provider-listed prices, biomarkers, collection options and typical turnaround times. Information only, not medical care.",
      address: { "@type": "PostalAddress", addressCountry: "GB" },
      sameAs: ["https://twitter.com/myhealthcheckup"],
    },
    {
      "@type": "WebSite",
      "@id": "https://myhealthcheckup.co.uk/#website",
      url: "https://myhealthcheckup.co.uk/",
      name: "YourHealth Checkup",
      publisher: { "@id": "https://myhealthcheckup.co.uk/#organization" },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate:
            "https://myhealthcheckup.co.uk/search?q={search_term_string}",
        },
        "query-input": "required name=search_term_string",
      },
    },
  ],
});

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    // Admin and account surfaces must run without third-party script. A visitor who
    // reaches /admin or /control by an in-app link from a public page still
    // has the consent script in memory, so load the admin page as a fresh
    // document instead; it then gets the admin CSP and no consent script.
    beforeLoad: ({ location }) => {
      if (typeof document === "undefined") return;
      if (
        isTrackingFreePath(location.pathname) &&
        document.getElementById(COOKIEBOT_SCRIPT_ID)
      ) {
        throw redirect({ href: location.href, reloadDocument: true });
      }
    },
    // Cards, tables and test pages across the public site show a provider's
    // accreditation and mark a sold-out test. Both are read once here, so the
    // server HTML carries what the hydrated page shows.
    loader: async ({ context, location }) => {
      const { prefetchPublicPageFacts } =
        await import("@/lib/public-page-facts");
      await prefetchPublicPageFacts(context.queryClient, location.pathname);
    },
    head: ({ matches }) => ({
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1.0" },
        // title / description are intentionally NOT set here. TanStack Router
        // concatenates root meta with route meta rather than merging by key, so
        // a sitewide default would emit a second title and description on every
        // page. Each route supplies its own via buildRouteHead().

        { name: "author", content: "YOURHEALTH CHECKUP LTD" },
        ...rootIndexingMeta(matches),
        {
          name: "google-site-verification",
          content: "d-S0SbPF-GVT1OxyYdzTj45dGI9dV0W5jRY76zau1GY",
        },
        { name: "geo.region", content: "GB" },
        { name: "geo.placename", content: "United Kingdom" },
        { property: "og:type", content: "website" },
        // og:title / og:description / og:url are intentionally NOT set here.
        // Each route supplies its own self-referencing social metadata via
        // buildRouteHead(), so a hardcoded homepage default would leak onto
        // sub-pages for crawlers that read the server-rendered shell.
        { property: "og:site_name", content: "YourHealth Checkup" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:site", content: "@myhealthcheckup" },
        { name: "theme-color", content: "#081129" },
        { name: "mobile-web-app-capable", content: "yes" },
        {
          name: "apple-mobile-web-app-status-bar-style",
          content: "black-translucent",
        },
      ],
      links: [
        // Warm the Cookiebot connections so the banner script, loaded after
        // hydration, does not pay DNS and TLS set-up on top. Admin and
        // account pages never load it, so they open no connection to it.
        ...(isTrackingFreePath(matches.at(-1)?.pathname ?? "/")
          ? []
          : [
              { rel: "preconnect", href: "https://consent.cookiebot.com" },
              { rel: "preconnect", href: "https://consentcdn.cookiebot.com" },
            ]),
        {
          rel: "preload",
          as: "font",
          type: "font/woff2",
          href: montserrat400Url,
          crossOrigin: "anonymous",
        },
        { rel: "stylesheet", href: appCss },
        { rel: "icon", type: "image/png", href: "/favicon.png" },
        { rel: "apple-touch-icon", href: "/favicon.png" },
        { rel: "manifest", href: "/manifest.json" },
        {
          rel: "alternate",
          hrefLang: "en-gb",
          href: "https://myhealthcheckup.co.uk/",
        },
        {
          rel: "alternate",
          hrefLang: "x-default",
          href: "https://myhealthcheckup.co.uk/",
        },
      ],
      scripts: [
        // Cookiebot is not in the server-rendered head. RootShell loads
        // it after hydration: see loadCookiebot() in src/lib/consent.ts.
        { type: "application/ld+json", children: ORG_JSONLD },
      ],
    }),
    shellComponent: RootShell,
    component: RootComponent,
    notFoundComponent: NotFoundComponent,
    errorComponent: RootErrorComponent,
  },
);

function RootShell({ children }: { children: React.ReactNode }) {
  // Consent banner. Loaded here, after hydration, so uc.js cannot insert its
  // dialog into <body> ahead of React's markup. The shell renders for every
  // route, including the not-found and error pages. It waits for the first
  // idle moment (at most 2 s) so it does not compete with hydration on
  // mobile. Admin and account pages never load it (see beforeLoad above), and
  // no page does while a session is in storage (mayLoadThirdPartyScript).
  useEffect(() => {
    const stopLoading = loadCookiebotWhenIdle();
    const stopWatching = leaveThirdPartyScriptsOnSignIn();
    return () => {
      stopLoading();
      stopWatching();
    };
  }, []);

  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className={LAUNCHER_PAGE_CLEARANCE}>
        {/* React's own container. Cookiebot's uc.js appends a hidden
            __uspapiLocator iframe to <body> while the page is still
            streaming; without this wrapper it can land inside a Suspense
            boundary's markers and fail hydration (or be deleted by React).
            Appended to <body> it now sits beside this div, where React
            skips unexpected nodes. display: contents keeps layout as before. */}
        <div id="app-root" style={{ display: "contents" }}>
          {children}
        </div>
        {/* Static, crawlable medical disclaimer + reviewer attribution (E-E-A-T). */}
        <p hidden id="static-medical-disclaimer" data-purpose="seo-eeat">
          <strong>Medical disclaimer:</strong> This site provides comparison
          information only and does not constitute medical advice. Consult your
          GP for medical guidance. Clinical content reviewed by Nathanial Smith,
          Registered Healthcare Professional (HCPC reg. PA43353).
        </p>
        <Scripts />
      </body>
    </html>
  );
}

const PageFallback = () => (
  <div className="flex items-center justify-center min-h-screen text-muted-foreground">
    Loading…
  </div>
);

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Crux Control and the admin sign-in pages are a separate app: no public
  // backdrop, floating nav or comparison bar over them.
  const isAdminArea = useRouterState({
    select: (s) => isAdminSurfacePath(s.location.pathname),
  });
  // The public assistant sends what is typed to a server function. It has no
  // place on an admin or account page.
  const isTrackingFree = useRouterState({
    select: (s) => isTrackingFreePath(s.location.pathname),
  });

  // ported from main.tsx — Web Vitals RUM reporter (no-op in dev)
  useEffect(() => {
    void import("@/lib/webVitals").then((m) => m.installWebVitals());
  }, []);

  // One delegated listener logs every outbound provider link click.
  useEffect(() => {
    let uninstall: (() => void) | undefined;
    void import("@/lib/affiliate/affiliate-tracking").then((m) => {
      uninstall = m.installAffiliateClickTracking();
    });
    return () => uninstall?.();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18nInstance}>
        <AuthProvider>
          <SessionSecurityProvider>
            <HelmetProvider>
              <DeferredAfterInteractive />
              <ScrollToTop />
              {!isAdminArea && <GlobalPageBackground />}
              <GlobalHreflang />
              <TestPageViewTracker />
              {!isAdminArea && <FloatingNavDock />}
              {!isTrackingFree && <SiteAssistant />}
              {!isAdminArea && <AutoReveal />}
              {!isAdminArea && <GlobalComparisonBar />}
              <div
                className={
                  isAdminArea ? "contents" : "public-accessibility contents"
                }
              >
                <ErrorBoundary>
                  <Suspense fallback={<PageFallback />}>
                    <Outlet />
                  </Suspense>
                </ErrorBoundary>
              </div>
            </HelmetProvider>
          </SessionSecurityProvider>
        </AuthProvider>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

const NotFoundPage = lazyWithRetry(() => import("@/pages/NotFound"));

function NotFoundComponent() {
  return (
    <Suspense fallback={<PageFallback />}>
      <NotFoundPage />
    </Suspense>
  );
}

function RootErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background px-6 text-center">
      <h1 className="text-2xl font-bold text-foreground mb-3">
        This page didn't load
      </h1>
      <p className="text-muted-foreground mb-8 max-w-md">
        Something went wrong on our end. You can try again or head back to the
        home page.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
          className="inline-flex items-center justify-center rounded-full bg-primary px-8 py-3 font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Try again
        </button>
        <a
          href="/"
          className="inline-flex items-center justify-center rounded-full border border-border bg-card px-8 py-3 font-semibold text-foreground transition-colors hover:bg-muted"
        >
          Go home
        </a>
      </div>
    </div>
  );
}
