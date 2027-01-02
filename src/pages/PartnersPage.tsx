import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import { Link } from "@/lib/router-compat";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import PageBanner from "@/components/sections/PageBanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Shield, Award, Users, TrendingUp } from "lucide-react";
const PartnersPage = () => {
  // One alphabetical list with no tiers (23/12/2026). Tier names such as
  // "Premium Partners" implied a ranking or paid status, and the platform has
  // no pay-to-rank.
  const partnerTiers = [
    {
      name: "Providers we list",
      description: `In alphabetical order. The order is not a ranking. ${COMMISSION.statement}`,
      partners: [
        {
          name: "Clinilabs",
          specialty: "Clinic blood tests and specialist pathology",
          accreditation: "ISO 15189",
        },
        {
          name: "EDGE",
          specialty: "Sport-specific home blood tests",
          accreditation: "UKAS",
        },
        {
          name: "Goodbody Clinic",
          specialty: "Blood tests at pharmacy clinics",
          accreditation: "CQC",
        },
        {
          name: "Lola Health",
          specialty: "At-home blood testing",
          accreditation: "UKAS",
        },
        {
          name: "London Health Company",
          specialty: "Blood tests at London clinics",
          accreditation: "CQC",
        },
        {
          name: "London Medical Laboratory",
          specialty: "Home kits and in-store blood tests",
          accreditation: "CQC",
        },
        {
          name: "Medical Diagnosis",
          specialty: "Diagnostic blood tests at clinics",
          accreditation: "UKAS",
        },
        {
          name: "Medichecks",
          specialty: "Home and clinic blood tests",
          accreditation: "UKAS",
        },
        {
          name: "Randox Health",
          specialty: "Clinic health checks and home kits",
          accreditation: "UKAS",
        },
      ],
    },
  ];
  const accreditations = [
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
      name: "MHRA",
      description: "Medicines and Healthcare Regulatory Agency",
      icon: Shield,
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
          subtitle="We list accredited UK test providers side by side. This page shows who we list and how a provider can join."
        />

        {/* Partner Standards */}
        <section className="py-16 bg-white">
          <div className="container mx-auto px-4">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4 text-[#081129]">
                Our partnership standards
              </h2>
              <p className="text-[#081129] font-medium text-base">
                Each provider meets the standards that apply to its service
              </p>
            </div>
            <div className="grid md:grid-cols-4 gap-4">
              {accreditations.map((accreditation, index) => (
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
                Blood tests and screening from accredited UK providers
              </p>
            </div>
            <div className="space-y-12">
              {partnerTiers.map((tier, tierIndex) => (
                <div key={tierIndex}>
                  <div className="text-center mb-8">
                    <h3 className="font-bold mb-2 text-2xl text-[#081129]">
                      {tier.name}
                    </h3>
                    <p className="font-medium text-[#081129]">
                      {tier.description}
                    </p>
                  </div>
                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {tier.partners.map((partner, partnerIndex) => (
                      <Card key={partnerIndex} className="relative rounded-3xl">
                        <CardHeader>
                          <div className="flex justify-between items-start">
                            <CardTitle className="text-lg">
                              {partner.name}
                            </CardTitle>
                            <Badge variant="secondary" className="text-xs">
                              {partner.accreditation}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="bg-white">
                          <p className="mb-4 text-[#081129] text-sm font-semibold">
                            {partner.specialty}
                          </p>
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="w-full"
                          >
                            <Link to="/trusted-providers">View tests</Link>
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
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
                    Appear beside other accredited providers, with your prices
                    and biomarkers shown in full.
                  </p>
                </Card>
                <Card className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Shield className="h-8 w-8 text-[#081129]" />
                    <h3 className="text-xl font-semibold">Quality assurance</h3>
                  </div>
                  <p className="text-muted-foreground">
                    Join providers that use UKAS-accredited laboratories or
                    CQC-regulated clinics.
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
                    Appear beside other accredited UK providers on an
                    independent comparison platform.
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
                    <li>• Analysis in a UKAS-accredited laboratory</li>
                    <li>• CQC registration for clinic services</li>
                    <li>• Proven quality standards</li>
                    <li>• Customer service excellence</li>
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
