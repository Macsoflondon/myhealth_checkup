import { Helmet } from "react-helmet-async";
import { Link } from "@/lib/router-compat";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { CONSUMER_GUIDANCE_AIM } from "@/lib/legal/site-statements";
import { Card, CardContent } from "@/components/ui/card";
import {
  FileText,
  Shield,
  Cookie,
  Users,
  Handshake,
  Scale,
  Award,
  Accessibility,
  Stethoscope,
  MessageSquareWarning,
  Star,
} from "lucide-react";

const legalPages = [
  {
    title: "Privacy policy",
    path: "/privacy-policy",
    icon: Shield,
    description: "How we collect, use, and protect your personal data.",
  },
  {
    title: "Terms and conditions",
    path: "/terms",
    icon: FileText,
    description: "The terms governing your use of our platform.",
  },
  {
    title: "Cookie policy",
    path: "/cookies",
    icon: Cookie,
    description: "How we use cookies and similar technologies.",
  },
  {
    title: "Modern slavery statement",
    path: "/modern-slavery",
    icon: Users,
    description: "Our commitment to preventing modern slavery.",
  },
  {
    title: "Affiliate disclosure",
    path: "/affiliate-disclosure",
    icon: Handshake,
    description:
      "Whether any provider pays us commission, and how we disclose it.",
  },
  {
    title: "Fair trading policy",
    path: "/fair-trading",
    icon: Scale,
    description: "Our commitment to fair and transparent trading practices.",
  },
  {
    title: "How we rank",
    path: "/how-we-rank",
    icon: Award,
    description: "How we order tests and what our prices include.",
  },
  {
    title: "Review scores policy",
    path: "/review-scores-policy",
    icon: Star,
    description:
      "Which provider review scores we show, what we check and how to report one.",
  },
  {
    title: "Accessibility statement",
    path: "/accessibility",
    icon: Accessibility,
    description: "Our commitment to accessible, inclusive digital experiences.",
  },
  {
    title: "Medical review & editorial standards",
    path: "/about/medical-review",
    icon: Stethoscope,
    description:
      "Clinical content reviewed by Nathanial Smith, Registered Healthcare Professional (HCPC reg. PA43353).",
  },
  {
    title: "Feedback & complaints",
    path: "/complaints",
    icon: MessageSquareWarning,
    description:
      "How to raise a concern, give feedback, or make a complaint about our platform.",
  },
];

const LegalPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet></Helmet>
      <Header />
      <main className="flex-grow bg-white">
        <PageBanner
          title="Legal"
          subtitle="Our policies, terms, and compliance documents."
        />
        <div className="container mx-auto px-4 py-12">
          <div className="max-w-4xl mx-auto grid sm:grid-cols-2 gap-6">
            {legalPages.map(({ title, path, icon: Icon, description }) => (
              <Link key={path} to={path}>
                <Card className="h-full hover:shadow-lg transition-shadow border-brand-navy/10 hover:border-brand-turquoise/40">
                  <CardContent className="p-6 flex items-start gap-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Icon className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-foreground mb-1">
                        {title}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>

          {/* ========== What we aim to follow in consumer law ========== */}
          <section
            id="cma-dmcc-compliance"
            aria-label="Our approach to consumer law"
            className="max-w-4xl mx-auto mt-10 bg-brand-navy text-white rounded-2xl border border-brand-turquoise/30 shadow-lg p-6 sm:p-8"
          >
            <h2 className="font-semibold text-brand-turquoise text-lg sm:text-xl mb-3">
              Our approach to consumer law
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-white/85">
              {CONSUMER_GUIDANCE_AIM} Each price includes the mandatory fees we
              know of, or says what it leaves out. No list has a sponsored
              place, we explain how each list is ordered, and we read provider
              prices about every 6 hours. Read our{" "}
              <Link
                to="/how-we-rank"
                className="underline hover:text-brand-turquoise transition-colors"
              >
                page on how we order tests
              </Link>{" "}
              and{" "}
              <Link
                to="/fair-trading"
                className="underline hover:text-brand-turquoise transition-colors"
              >
                fair trading policy
              </Link>
              . To raise a concern, see our{" "}
              <Link
                to="/complaints"
                className="underline hover:text-brand-turquoise transition-colors"
              >
                feedback &amp; complaints process
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default LegalPage;
