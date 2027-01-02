import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import { Link } from "@/lib/router-compat";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import PageBanner from "@/components/sections/PageBanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Shield, Award, Users, TrendingUp } from "lucide-react";
import { providers } from "@/constants/providers";
import { getProviderProfileRoute } from "@/utils/providerRoutes";
import { AccreditationChips } from "@/components/providers/AccreditationBadges";
const PartnersPage = () => {
  // One alphabetical list with no tiers (23/12/2026). Tier names such as
  // "Premium Partners" implied a ranking or paid status, and the platform has
  // no pay-to-rank. The list is the roster itself. Each card shows what the
  // accreditation record holds for the provider: a typed badge and a typed
  // line about each provider stood here until 31/12/2026.
  const partners = [...providers].sort((a, b) => a.name.localeCompare(b.name));
  const registers = [
    {
      name: "UKAS",
      description: "United Kingdom Accreditation Service",
      icon: Shield,
    },
    {
      name: "CQC",
      description: "Care Quality Commission",
      icon: Award,
    },
    {
      name: "ISO 15189",
      description: "Medical Laboratory Standard",
      icon: Award,
    },
  ];
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet></Helmet>
      <Header />
      <main className="flex-grow">
        <PageBanner
          title="Our Healthcare"
          accent="Partners"
          subtitle="We list UK test providers side by side. This page shows who we list and how a provider can join."
        />

        {/* Partner Standards */}
        <section className="py-16 bg-white">
          <div className="container mx-auto px-4">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4 text-[#081129]">
                Our partnership standards
              </h2>
              <p className="text-[#081129] font-medium text-base">
                Each provider meets the standards that apply to its service. We
                record what each public register shows for a provider, and its
                page shows what we hold a reference for.
              </p>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              {registers.map((accreditation, index) => (
                <Card
                  key={index}
                  className="text-center p-3 bg-[#081129] shadow-white shadow-lg"
                >
                  <accreditation.icon className="h-8 w-8 text-white mx-auto mb-2" />
                  <h3 className="mb-1 text-[#22c0d4] text-base font-bold">
                    {accreditation.name}
                  </h3>
                  <p className="text-xs text-[#22c0d4] font-semibold">
                    {accreditation.description}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Partner Categories */}
        <section className="py-16 bg-white">
          <div className="container mx-auto px-4">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4 text-[#081129]">
                Partner network
              </h2>
              <p className="text-xl text-[#081129]">
                Blood tests and screening from UK providers
              </p>
            </div>
            <div className="text-center mb-8">
              <h3 className="font-bold mb-2 text-2xl text-[#081129]">
                Providers we list
              </h3>
              <p className="font-medium text-[#081129]">
                In alphabetical order. The order is not a ranking.{" "}
                {COMMISSION.statement}
              </p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {partners.map((partner) => (
                <Card key={partner.id} className="relative rounded-3xl">
                  <CardHeader>
                    <CardTitle className="text-lg">{partner.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="bg-white">
                    {/* From the accreditation record. A provider the record
                        does not show has nothing here. */}
                    <div className="mb-4 flex min-h-5 flex-wrap gap-x-4 gap-y-1 text-sm">
                      <AccreditationChips providerId={partner.id} full />
                    </div>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      <Link to={getProviderProfileRoute(partner.id)}>
                        View tests
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Partnership Benefits */}
        <section className="py-16 bg-white">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto">
              <h2 className="text-3xl font-bold text-center mb-12 text-[#081129]">
                Why providers partner with us
              </h2>
              <div className="grid md:grid-cols-2 gap-8">
                <Card className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Users className="h-8 w-8 text-[#081129]" />
                    <h3 className="text-xl font-semibold">
                      Reach more customers
                    </h3>
                  </div>
                  <p className="text-muted-foreground">
                    Reach UK adults aged 30 to 60 who compare health tests
                    before they book.
                  </p>
                </Card>
                <Card className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <TrendingUp className="h-8 w-8 text-[#081129]" />
                    <h3 className="text-xl font-semibold">
                      Increase visibility
                    </h3>
                  </div>
                  <p className="text-muted-foreground">
                    Appear beside other UK providers, with your prices and
                    biomarkers shown in full.
                  </p>
                </Card>
                <Card className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Shield className="h-8 w-8 text-[#081129]" />
                    <h3 className="text-xl font-semibold">
                      Your register entries
                    </h3>
                  </div>
                  <p className="text-muted-foreground">
                    Your page shows the UKAS and CQC register entries we hold a
                    reference for.
                  </p>
                </Card>
                <Card className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Award className="h-8 w-8 text-[#081129]" />
                    <h3 className="text-xl font-semibold">
                      Industry recognition
                    </h3>
                  </div>
                  <p className="text-muted-foreground">
                    Appear beside other UK providers on an independent
                    comparison platform.
                  </p>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* Become a partner */}
        <section className="py-16 bg-slate-50">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <h2 className="text-3xl font-bold mb-6 text-[#081129]">
                Become a partner
              </h2>
              <p className="text-xl text-[#081129] mb-8">
                Are you a healthcare provider interested in joining our network?
                We'd love to hear from you.
              </p>
              <div className="grid md:grid-cols-2 gap-6 mb-8">
                <Card className="p-6">
                  <h3 className="font-semibold mb-2">
                    Partnership requirements
                  </h3>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>
                      • The laboratory that analyses your samples, with its UKAS
                      reference
                    </li>
                    <li>
                      • Your CQC registration, if you run clinics in England
                    </li>
                    <li>• A published price for each test</li>
                  </ul>
                </Card>
                <Card className="p-6">
                  <h3 className="font-semibold mb-2">What we offer</h3>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>• Marketing support</li>
                    <li>• Technology integration</li>
                    <li>• Customer insights</li>
                    <li>• Performance analytics</li>
                  </ul>
                </Card>
              </div>
              <Button asChild size="lg">
                <Link to="/contact">Apply to become a partner</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
      <Footer />
    </div>
  );
};
export default PartnersPage;
