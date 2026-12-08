import MainLayout from "@/layouts/MainLayout";
import IntelligentSearch from "@/components/search/IntelligentSearch";
import PageBanner from "@/components/sections/PageBanner";

const IntelligentSearchPage = () => {
  return (
    <MainLayout>
      <PageBanner
        title="Intelligent"
        accent="Search"
        subtitle="Search private blood tests by name, biomarker or category."
      />
      <IntelligentSearch />
    </MainLayout>
  );
};

export default IntelligentSearchPage;
