import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { NewsletterLinkAction } from "@/components/newsletter/NewsletterLinkAction";

/** Where the unsubscribe link in a newsletter email leads. */
const NewsletterUnsubscribePage = () => (
  <div className="min-h-screen flex flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Unsubscribe"
        subtitle="One press, and our emails about new tests and providers stop."
      />
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-xl mx-auto">
          <NewsletterLinkAction action="unsubscribe" />
        </div>
      </div>
    </main>
    <Footer />
  </div>
);

export default NewsletterUnsubscribePage;
