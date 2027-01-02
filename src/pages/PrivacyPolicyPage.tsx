import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PrivacyPolicy from "@/components/compliance/PrivacyPolicy";
import PageBanner from "@/components/sections/PageBanner";

const PrivacyPolicyPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet></Helmet>
      <Header />
      <main className="flex-grow bg-white">
        <PageBanner
          title="Privacy policy"
          subtitle="What we do with your personal data, why, and the choices you have."
        />
        <PrivacyPolicy />
      </main>
      <Footer />
    </div>
  );
};

export default PrivacyPolicyPage;
