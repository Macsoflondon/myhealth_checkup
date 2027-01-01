import { Helmet } from "react-helmet-async";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Link } from "@/lib/router-compat";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Shield,
  Activity,
  Heart,
  Target,
  AlertTriangle,
  Microscope,
  Info,
  Users,
  Clock,
  Beaker,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { CancerScreeningDisclaimer } from "@/components/compliance/CancerScreeningDisclaimer";
import PageBanner from "@/components/sections/PageBanner";

const biomarkerData = [
  {
    id: "psa",
    name: "PSA (Prostate-Specific Antigen)",
    shortName: "PSA",
    icon: Activity,
    cancerTypes: ["Prostate Cancer"],
    category: "Men's Health",
    description:
      "A protein produced by the prostate gland. Elevated levels may indicate prostate cancer, benign prostatic hyperplasia (BPH), or prostatitis.",
    whatItMeasures:
      "PSA tests measure the concentration of prostate-specific antigen in the blood, typically reported in nanograms per millilitre (ng/mL).",
    clinicalSignificance: [
      "Elevated PSA levels can indicate prostate cancer but are not diagnostic on their own",
      "Doctors can use the ratio of free to total PSA to read a borderline result",
      "Men, and anyone with a prostate, can ask a GP about a PSA test. The GP explains the benefits and risks first",
    ],
    limitations: [
      "A raised PSA does not mean you have cancer. An enlarged prostate, an infection, exercise and recent ejaculation can raise it too",
      "A PSA inside the range does not rule out prostate cancer",
      "An inaccurate result can lead to tests or treatment you do not need",
    ],
    variants: ["PSA Total", "PSA Free", "PSA Ratio", "PSA Density"],
  },
  {
    id: "ca125",
    name: "CA-125 (Cancer Antigen 125)",
    shortName: "CA-125",
    icon: Heart,
    cancerTypes: [
      "Ovarian Cancer",
      "Fallopian Tube Cancer",
      "Peritoneal Cancer",
    ],
    category: "Women's Health",
    description:
      "A protein found on the surface of ovarian cancer cells and some normal tissue. Elevated levels may suggest ovarian cancer or other conditions.",
    whatItMeasures:
      "CA-125 tests measure the concentration of this glycoprotein in blood, reported in units per millilitre (U/mL).",
    clinicalSignificance: [
      "Doctors use it when symptoms suggest ovarian cancer",
      "A raised result leads to an ultrasound scan of the tummy and pelvis",
    ],
    limitations: [
      "In a UK trial, screening women with it did not cut deaths from ovarian cancer",
      "Endometriosis, pelvic inflammatory disease, pregnancy and periods can raise it",
      "Normal CA-125 doesn't rule out ovarian cancer",
    ],
    variants: ["CA-125", "HE4 (Human Epididymis Protein 4)", "ROMA Score"],
  },
  {
    id: "cea",
    name: "CEA (Carcinoembryonic Antigen)",
    shortName: "CEA",
    icon: Target,
    cancerTypes: [
      "Colorectal Cancer",
      "Lung Cancer",
      "Breast Cancer",
      "Pancreatic Cancer",
    ],
    category: "General Cancer Marker",
    description:
      "A protein involved in cell adhesion that can be elevated in various cancers. Originally thought to be specific to colon cancer but found in multiple cancer types.",
    whatItMeasures:
      "CEA blood tests measure the concentration of this antigen, typically reported in nanograms per millilitre (ng/mL).",
    clinicalSignificance: [
      "Doctors mainly use it to follow bowel cancer treatment and to check whether the cancer has come back",

      "A doctor may check for recurrence when CEA rises after treatment",
      "Used alongside imaging to guide treatment decisions",
    ],
    limitations: [
      "Not specific to any single cancer type",
      "Liver disease and inflammatory bowel disease can raise it, and smokers tend to have higher levels",
      "Doctors do not use it to screen the general population",
      "Not all cancers make CEA, so a result inside the range does not rule cancer out",
    ],
    variants: ["CEA", "CA 19-9 (often paired for GI cancers)"],
  },
  {
    id: "afp",
    name: "AFP (Alpha-Fetoprotein)",
    shortName: "AFP",
    icon: AlertTriangle,
    cancerTypes: [
      "Liver Cancer (Hepatocellular Carcinoma)",
      "Testicular Cancer",
      "Ovarian Germ Cell Tumours",
    ],
    category: "Liver & Reproductive",
    description:
      "A protein normally produced by the foetal liver and yolk sac. In adults, elevated levels may indicate liver cancer or certain germ cell tumours.",
    whatItMeasures:
      "AFP blood tests measure the concentration of alpha-fetoprotein, reported in nanograms per millilitre (ng/mL) or international units per millilitre (IU/mL).",
    clinicalSignificance: [
      "Doctors use it, usually with an ultrasound scan, to check people with long-term liver disease for liver cancer",
      "Hospital teams use it to follow some testicular cancers after treatment",
    ],
    limitations: [
      "Long-term hepatitis, cirrhosis and other liver conditions can raise it",
      "It is high during pregnancy, which has nothing to do with cancer",
      "It is not accurate enough to screen everyone",
    ],
    variants: ["AFP", "AFP-L3"],
  },
  {
    id: "ca19-9",
    name: "CA 19-9 (Carbohydrate Antigen 19-9)",
    shortName: "CA 19-9",
    icon: Beaker,
    cancerTypes: ["Pancreatic Cancer", "Bile Duct Cancer", "Stomach Cancer"],
    category: "Gastrointestinal",
    description:
      "A carbohydrate tumour marker primarily associated with pancreatic and biliary tract cancers. Useful for monitoring treatment response.",
    whatItMeasures:
      "CA 19-9 tests measure the concentration of this carbohydrate antigen in blood, reported in units per millilitre (U/mL).",
    clinicalSignificance: [
      "Doctors use it to follow pancreatic cancer treatment and to look for the cancer coming back",
      "It can help doctors tell pancreatic or bile duct cancer from other conditions",
    ],
    limitations: [
      "Doctors do not use it to test people without symptoms, because many conditions can raise it",
      "Pancreatitis, gallstones, cystic fibrosis and liver disease can raise it",

      "A result inside the range does not rule cancer out",
    ],
    variants: ["CA 19-9"],
  },
  {
    id: "ca15-3",
    name: "CA 15-3 (Cancer Antigen 15-3)",
    shortName: "CA 15-3",
    icon: Heart,
    cancerTypes: ["Breast Cancer"],
    category: "Women's Health",
    description:
      "A glycoprotein shed from breast cancer cells. Primarily used to monitor treatment of metastatic breast cancer, not to find a new cancer.",
    whatItMeasures:
      "CA 15-3 tests measure the concentration of this tumour-associated antigen, reported in units per millilitre (U/mL).",
    clinicalSignificance: [
      "Doctors use it after a breast cancer diagnosis, to follow treatment and to watch for the cancer coming back",
    ],
    limitations: [
      "Doctors do not use it to screen for breast cancer or to find it early",
      "Cirrhosis, hepatitis and benign breast conditions can raise it",
      "Some breast cancers do not make it, so a result inside the range does not rule cancer out",
    ],
    variants: ["CA 15-3", "CA 27.29 (similar marker)"],
  },
  {
    id: "fit",
    name: "FIT (Faecal Immunochemical Test)",
    shortName: "FIT",
    icon: Target,
    cancerTypes: ["Colorectal Cancer", "Bowel Polyps"],
    category: "Bowel Health",
    description:
      "A stool-based test that detects hidden blood in faeces, which can be a sign of bowel cancer or polyps.",
    whatItMeasures:
      "FIT detects human haemoglobin (blood) in stool samples using antibodies specific to human blood.",
    clinicalSignificance: [
      "In England the NHS sends a free FIT kit every 2 years to people aged 50 to 74 who are registered with a GP",
      "Blood in a sample often has a cause other than cancer",
    ],
    limitations: [
      "It finds blood, not cancer. When the kit finds blood, the next test is usually a colonoscopy",
      "It can miss a polyp or a cancer that is not bleeding when you take the sample",
      "See your GP about any symptom, even if the kit finds no blood",
    ],
    variants: ["FIT", "Quantitative FIT (qFIT)"],
  },
];

const CancerBiomarkersReferencePage = () => {
  return (
    <>
      <Helmet>
        <meta
          name="keywords"
          content="cancer biomarkers, tumour markers, PSA test, CA-125, CEA, AFP, CA 19-9, cancer screening markers, blood test cancer markers"
        />
      </Helmet>

      <Header />

      <main className="min-h-screen bg-background">
        <PageBanner
          title="Cancer biomarkers reference library"
          subtitle="A comprehensive guide to understanding tumour markers, what they measure, and their role in cancer screening and monitoring."
        >
          <Badge className="mb-4 bg-primary/20 text-primary border-primary/30 absolute top-4 left-1/2 -translate-x-1/2 hidden">
            <BookOpen className="h-4 w-4 mr-1" />
            Educational Resource
          </Badge>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
            <Button
              size="lg"
              className="w-full sm:w-auto bg-primary hover:bg-primary/90 whitespace-nowrap"
              asChild
            >
              <Link to="/cancer-screening-compare">Compare cancer tests</Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto border-white/30 text-white hover:bg-white/10 whitespace-nowrap"
              asChild
            >
              <Link to="/tests/cancer">View cancer screening</Link>
            </Button>
          </div>
        </PageBanner>

        {/* Disclaimer */}
        <div className="container mx-auto px-4 py-6">
          <CancerScreeningDisclaimer variant="full" />
        </div>

        {/* Introduction */}
        <section className="py-8 border-b">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto">
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="py-6">
                  <div className="flex gap-4">
                    <div className="flex-shrink-0">
                      <Info className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold mb-2">
                        Understanding tumour markers
                      </h2>
                      <p className="text-muted-foreground text-sm leading-relaxed">
                        Tumour markers are substances, usually proteins, that
                        cancer cells make or that the body makes in response to
                        cancer. Other conditions raise them too, so no marker
                        can diagnose cancer on its own. None is accurate enough
                        to screen everyone. See your GP about any symptom,
                        whatever a result says.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Biomarker Cards */}
        <section className="py-12">
          <div className="container mx-auto px-4">
            <div className="max-w-5xl mx-auto space-y-8">
              {biomarkerData.map((marker) => {
                const IconComponent = marker.icon;
                return (
                  <Card key={marker.id} className="overflow-hidden">
                    <CardHeader className="bg-muted/30 pb-4">
                      <div className="flex items-start justify-between flex-wrap gap-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-[#e70d69] text-white">
                            <IconComponent className="h-5 w-5" />
                          </div>
                          <div>
                            <CardTitle className="text-xl">
                              {marker.name}
                            </CardTitle>
                            <CardDescription className="mt-1">
                              {marker.category}
                            </CardDescription>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {marker.cancerTypes.map((type, idx) => (
                            <Badge
                              key={idx}
                              variant="secondary"
                              className="text-xs"
                            >
                              {type}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-6">
                      <p className="text-muted-foreground mb-6">
                        {marker.description}
                      </p>

                      <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="measures">
                          <AccordionTrigger className="text-sm font-medium">
                            <span className="flex items-center gap-2">
                              <Beaker className="h-4 w-4 text-primary" />
                              What It Measures
                            </span>
                          </AccordionTrigger>
                          <AccordionContent>
                            <p className="text-sm text-muted-foreground">
                              {marker.whatItMeasures}
                            </p>
                            <div className="mt-3 p-3 bg-muted/50 rounded-lg">
                              <p className="text-sm">
                                {marker.id === "fit"
                                  ? "Your report says whether the laboratory found blood in the sample."
                                  : "Each laboratory sets its own range. Your report shows the range it used."}
                              </p>
                            </div>
                          </AccordionContent>
                        </AccordionItem>

                        <AccordionItem value="significance">
                          <AccordionTrigger className="text-sm font-medium">
                            <span className="flex items-center gap-2">
                              <Microscope className="h-4 w-4 text-primary" />
                              Clinical Significance
                            </span>
                          </AccordionTrigger>
                          <AccordionContent>
                            <ul className="space-y-2">
                              {marker.clinicalSignificance.map((point, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-start gap-2 text-sm text-muted-foreground"
                                >
                                  <span className="text-primary mt-1">•</span>
                                  {point}
                                </li>
                              ))}
                            </ul>
                          </AccordionContent>
                        </AccordionItem>

                        <AccordionItem value="limitations">
                          <AccordionTrigger className="text-sm font-medium">
                            <span className="flex items-center gap-2">
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                              Important Limitations
                            </span>
                          </AccordionTrigger>
                          <AccordionContent>
                            <ul className="space-y-2">
                              {marker.limitations.map((point, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-start gap-2 text-sm text-muted-foreground"
                                >
                                  <span className="text-amber-500 mt-1">•</span>
                                  {point}
                                </li>
                              ))}
                            </ul>
                          </AccordionContent>
                        </AccordionItem>

                        {marker.variants.length > 1 && (
                          <AccordionItem value="variants">
                            <AccordionTrigger className="text-sm font-medium">
                              <span className="flex items-center gap-2">
                                <Shield className="h-4 w-4 text-primary" />
                                Test Variants
                              </span>
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="flex flex-wrap gap-2">
                                {marker.variants.map((variant, idx) => (
                                  <Badge
                                    key={idx}
                                    className="bg-primary/10 text-primary border-primary/20"
                                  >
                                    {variant}
                                  </Badge>
                                ))}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        )}
                      </Accordion>

                      <div className="mt-6 pt-4 border-t flex flex-wrap gap-3">
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            to={`/cancer-screening-compare?type=${marker.id === "psa" ? "prostate" : marker.id === "ca125" ? "ovarian" : marker.id === "fit" ? "bowel" : marker.id === "ca15-3" ? "breast" : "multi"}`}
                          >
                            Compare {marker.shortName} tests
                          </Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Key Points Summary */}
        <section className="py-12 bg-muted/30">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto">
              <h2 className="text-2xl font-heading font-bold text-center mb-8">
                Key points to remember
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Shield className="h-5 w-5 text-primary" />
                      Markers Are Not Diagnostic
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">
                      A positive tumour marker result does not mean you have
                      cancer. Similarly, a negative result does not guarantee
                      you are cancer-free. Results must be interpreted by
                      healthcare professionals alongside other tests.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Clock className="h-5 w-5 text-primary" />
                      Monitoring Over Time
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">
                      Tumour markers are often most useful when tracked over
                      time. Changes in marker levels (rising or falling) can
                      provide important information about disease progression or
                      treatment response.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      False Positives & Negatives
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">
                      Many factors can affect tumour marker levels, including
                      benign conditions, medications, and laboratory variations.
                      This is why clinical context is essential for accurate
                      interpretation.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Users className="h-5 w-5 text-primary" />
                      Consult Healthcare Professionals
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">
                      Always discuss your results with a qualified healthcare
                      professional who can consider your complete medical
                      history, symptoms, and other test results to provide
                      appropriate guidance.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-12 bg-[#081129]">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <h2 className="text-2xl sm:text-3xl font-heading font-bold text-white mb-4">
                Ready to compare cancer screening tests?
              </h2>
              <p className="text-white/90 mb-6">
                Compare cancer screening tests from trusted UK providers. Find
                the right test for your needs with transparent pricing and clear
                biomarker information.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Button
                  size="lg"
                  className="w-full sm:w-auto bg-primary hover:bg-primary/90 whitespace-nowrap"
                  asChild
                >
                  <Link to="/cancer-screening-compare">
                    Compare cancer tests
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* NHS Resources */}
        <section className="py-8 border-t">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto text-center">
              <p className="text-sm text-muted-foreground mb-4">
                Read about cancer screening on the NHS website:
              </p>
              <Button
                variant="link"
                className="h-auto whitespace-normal text-primary"
                asChild
              >
                <a
                  href="https://www.nhs.uk/conditions/cancer/screening/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Visit NHS Cancer Screening Information
                  <ExternalLink className="h-4 w-4 ml-1" />
                </a>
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
    </>
  );
};

export default CancerBiomarkersReferencePage;
