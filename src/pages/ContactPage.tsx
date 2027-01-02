import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { useState, useEffect, useRef } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "@/lib/router-compat";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import { StandardPageHero } from "@/components/layout/StandardPageHero";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import SupportSLA from "@/components/compliance/SupportSLA";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Phone, Mail, MapPin, Globe, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/hooks/use-toast";
import { logger } from "@/lib/logger";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { useServerFn } from "@tanstack/react-start";
import { submitContactMessage } from "@/lib/contact/contact.functions";
import {
  CONTACT_NOT_SENT,
  CONTACT_REPLY_TIME,
  contactFormSchema,
  type ContactFormData,
} from "@/lib/contact/contact.shared";
import {
  getProviderName,
  getProviderWebsite,
  providers,
} from "@/constants/providers";
import { supabase } from "@/integrations/supabase/client";
import { isUuid } from "@/lib/is-uuid";
import { getProviderContact } from "@/constants/providerContacts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

const ContactPage = () => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const formCardRef = useRef<HTMLDivElement>(null);
  // A field no person can see or reach. A robot that fills every field is
  // refused by the server.
  const trapRef = useRef<HTMLInputElement>(null);
  const sendContact = useServerFn(submitContactMessage);

  const form = useForm<ContactFormData>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      subject: "",
      message: "",
    },
  });

  useEffect(() => {
    if (searchParams.get("topic") === "test-finder") {
      form.setValue("subject", "Help me find a test");
      setTimeout(() => {
        formCardRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 100);
    }
  }, [searchParams, form]);

  // "Enquire" on a test card links here with the test's id. The message to
  // support then names the test, and the visitor can change it.
  const testId = searchParams.get("test");
  useEffect(() => {
    if (!isUuid(testId ?? "")) return;
    let left = false;
    void supabase
      .from("unified_provider_tests")
      .select("test_name, provider_id")
      .eq("id", testId as string)
      .maybeSingle()
      .then(({ data }) => {
        if (left || !data?.test_name || form.getValues("subject")) return;
        form.setValue(
          "subject",
          `${data.test_name} from ${getProviderName(data.provider_id ?? "")}`.slice(
            0,
            200,
          ),
        );
      });
    return () => {
      left = true;
    };
  }, [testId, form]);

  const onSubmit = async (data: ContactFormData) => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await sendContact({
        data: { ...data, hp: trapRef.current?.value ?? "" },
      });
      toast({
        title: "Message sent",
        description: `Your reference is ${result.reference}. ${result.acknowledged ? "We have emailed it to you. " : ""}We aim to reply within two business days.`,
      });
      form.reset();
    } catch (error) {
      const description =
        error instanceof Error && error.message
          ? error.message
          : CONTACT_NOT_SENT;
      logger.error("[contact] submit failed", error);
      setSubmitError(description);
      toast({ title: "Message not sent", description, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <meta property="og:type" content="website" />
        <script type="application/ld+json">
          {serializeJsonLd({
            "@context": "https://schema.org",
            "@type": "ContactPage",
            name: "YourHealth Checkup",
            url: "https://myhealthcheckup.co.uk/contact",
            description:
              "Contact YourHealth Checkup, an independent UK comparison platform for private blood tests and cancer screening.",
            mainEntity: {
              "@type": "Organization",
              name: "YourHealth Checkup",
              legalName: "YOURHEALTH CHECKUP LTD",
              email: "support@myhealthcheckup.co.uk",
              address: {
                "@type": "PostalAddress",
                streetAddress: "2/369 Clapham Road",
                addressLocality: "London",
                postalCode: "SW9 9BT",
                addressCountry: "GB",
              },
              areaServed: "GB",
            },
            isPartOf: {
              "@type": "WebSite",
              name: "YourHealth Checkup",
              url: "https://myhealthcheckup.co.uk",
            },
          })}
        </script>
      </Helmet>
      <Header />
      <main className="flex-grow bg-[#081129] md:bg-white">
        <StandardPageHero
          title="Contact us"
          strapline="Send us a question about the site or a test we list. For a test you have booked, ask the provider."
        />
        <div className="container mx-auto px-4 py-12 bg-white">
          <div className="max-w-6xl mx-auto">
            {/* Row 1: Form + Provider Directory */}
            <div className="grid lg:grid-cols-2 gap-12">
              {/* Contact Form */}
              <div ref={formCardRef}>
                <Card className="text-[#081129]">
                  <CardHeader>
                    <CardTitle>Send us a message</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Form {...form}>
                      <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        className="space-y-6"
                      >
                        <input
                          ref={trapRef}
                          type="text"
                          name="company"
                          tabIndex={-1}
                          autoComplete="off"
                          aria-hidden="true"
                          className="hidden"
                        />
                        <div className="grid md:grid-cols-2 gap-4">
                          <FormField
                            control={form.control}
                            name="firstName"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>First Name</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter your first name"
                                    maxLength={100}
                                    className="placeholder:text-brand-turquoise-text"
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          <FormField
                            control={form.control}
                            name="lastName"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Last Name</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter your last name"
                                    maxLength={100}
                                    className="placeholder:text-brand-turquoise-text"
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email Address</FormLabel>
                              <FormControl>
                                <Input
                                  type="email"
                                  placeholder="Enter your email"
                                  maxLength={255}
                                  className="placeholder:text-brand-turquoise-text"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="phone"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Phone Number (Optional)</FormLabel>
                              <FormControl>
                                <Input
                                  type="tel"
                                  placeholder="Enter your phone number"
                                  maxLength={20}
                                  className="placeholder:text-brand-turquoise-text"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="subject"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Subject</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="What's this about?"
                                  maxLength={200}
                                  className="placeholder:text-brand-turquoise-text"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="message"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Message</FormLabel>
                              <FormControl>
                                <Textarea
                                  placeholder="Tell us how we can help you..."
                                  className="min-h-[120px] text-base bg-white placeholder:text-brand-turquoise-text"
                                  maxLength={2000}
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <p className="text-sm text-muted-foreground">
                          We email your details and message to our support
                          mailbox, so that we can answer you. This website keeps
                          no other copy. Our{" "}
                          <Link to="/privacy-policy" className="underline">
                            privacy policy
                          </Link>{" "}
                          says more.
                        </p>
                        {submitError && (
                          <Alert variant="destructive">
                            <AlertDescription>{submitError}</AlertDescription>
                          </Alert>
                        )}
                        <Button
                          type="submit"
                          className="w-full"
                          disabled={isSubmitting}
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            "Send Message"
                          )}
                        </Button>
                      </form>
                    </Form>
                  </CardContent>
                </Card>
              </div>

              {/* Provider Contact Directory */}
              <Card className="text-[#081129]">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Phone className="h-5 w-5" />
                    Provider contact details
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-4">
                    Ask the provider about a test you booked, a kit or a result.
                  </p>
                  <div className="space-y-3">
                    {/* One record holds the details (providerContacts.ts). A
                        provider without a confirmed number shows its website. */}
                    {providers.map((provider) => {
                      const { phone } = getProviderContact(provider.id);
                      const website = getProviderWebsite(provider.id);
                      return (
                        <div
                          key={provider.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 border-b border-gray-100 last:border-0"
                        >
                          <span className="min-w-0 font-medium text-sm">
                            {provider.name}
                          </span>
                          {phone ? (
                            <a
                              href={`tel:${phone.replace(/\s/g, "")}`}
                              className="inline-flex min-h-11 min-w-6 items-center text-sm text-brand-turquoise-text hover:text-[#e70d69] font-medium transition-colors"
                            >
                              {phone}
                            </a>
                          ) : website ? (
                            <a
                              href={website}
                              target="_blank"
                              rel={providerUrlRel(website)}
                              className="inline-flex min-h-11 min-w-6 items-center gap-1 text-sm text-brand-turquoise-text hover:text-[#e70d69] font-medium transition-colors"
                            >
                              <Globe className="h-3 w-3" aria-hidden="true" />
                              Its website
                              <span className="sr-only">
                                {" "}
                                ({provider.name}, opens in a new tab)
                              </span>
                            </a>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Row 2: Email Support + Office Address */}
            <div className="grid lg:grid-cols-2 gap-6 mt-6">
              <Card className="text-[#081129]">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Mail className="h-5 w-5" />
                    Email Support
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div>
                      <p className="font-medium">All Enquiries</p>
                      <p className="text-sm text-primary">
                        support@myhealthcheckup.co.uk
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-4">
                    We aim to reply within {CONTACT_REPLY_TIME}.
                  </p>
                </CardContent>
              </Card>

              <Card className="text-[#081129]">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5" />
                    Office Address
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <address className="not-italic">
                    <p className="font-medium">YOURHEALTH CHECKUP LTD</p>
                    <p>2/369 Clapham Road</p>
                    <p>SW London, SW9 9BT</p>
                    <p>United Kingdom</p>
                  </address>
                  <p className="text-sm mt-4 text-muted-foreground">
                    Company Registration: 16589056 (England & Wales)
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="mt-6">
              <SupportSLA variant="default" />
            </div>

            {/* Row 3: Emergency */}
            <div className="mt-6 w-full lg:max-w-[calc(50%-0.75rem)]">
              <Card className="text-[#081129]">
                <CardHeader>
                  <CardTitle>Emergency medical situations</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="rounded-lg bg-error p-4 text-error-foreground">
                    <p className="font-medium mb-2">Important Notice</p>
                    <p className="text-sm">
                      If you have a medical emergency, please call 999 or visit
                      your nearest A&E department immediately. Our service is
                      not suitable for urgent medical situations.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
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

export default ContactPage;
