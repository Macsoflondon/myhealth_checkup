import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/router-compat";

/**
 * What /auth and every account address show to a visitor who is not signed in,
 * while public member accounts are withdrawn. The member sign-in page
 * (src/pages/Auth.tsx) stays for when they open. Admins use /admin/login.
 */
const MemberAccountsPage = () => (
  <div className="min-h-screen flex flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Member accounts are not open yet"
        subtitle="You can use the site without one."
      />
      <div className="container mx-auto max-w-xl px-4 py-12">
        <p className="text-base text-slate-700">
          You do not need an account to compare tests, look up a biomarker or
          use the test finder. You book on the provider's own website.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/compare">Compare tests</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/find-test">Find a test</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/biomarker-database">Look up a biomarker</Link>
          </Button>
        </div>
      </div>
    </main>
    <Footer />
  </div>
);

export default MemberAccountsPage;
