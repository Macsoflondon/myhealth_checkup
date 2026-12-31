import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { NewsletterLinkAction } from "@/components/newsletter/NewsletterLinkAction";

/** Where the confirm link in a newsletter email leads. */
const NewsletterConfirmPage = () => (
  <div className="min-h-screen flex flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Confirm your subscription"
        subtitle="One press, and we email you about new tests and providers."
      />
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-xl mx-auto">
          <NewsletterLinkAction action="confirm" />
        </div>
      </div>
    </main>
    <Footer />
  </div>
);

export default NewsletterConfirmPage;
