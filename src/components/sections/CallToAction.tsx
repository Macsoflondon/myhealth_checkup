import { Button } from "@/components/ui/button";
import { useNavigate } from "@/lib/router-compat";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionHeading } from "@/components/ui/section-heading";
import { NavyDecorativeCircles } from "@/components/ui/navy-decorative-circles";

interface CallToActionProps {
  className?: string;
}

const CallToAction = ({ className }: CallToActionProps) => {
  const navigate = useNavigate();

  return (
    <section
      className={cn("py-10 bg-[#081129] relative overflow-hidden", className)}
    >
      <NavyDecorativeCircles />

      <div className="container mx-auto px-4 relative">
        <div className="max-w-5xl mx-auto text-center">
          <SectionHeading
            title="Take control of"
            gradientText="your health today"
            className="mb-6"
            titleClassName="text-white"
          />
          <p className="text-xl mb-5 text-white/90 my-0 py-0">
            Compare prices, biomarkers and result times across the UK providers
            we list.
          </p>
          <div className="flex flex-row gap-2 sm:gap-3 justify-center items-center flex-wrap">
            <Button
              size="lg"
              onClick={() => navigate("/find-test")}
              className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none sm:w-64 min-w-0 px-4 bg-brand-turquoise hover:bg-brand-pink text-brand-navy hover:text-white text-sm sm:text-base font-semibold rounded-xl shadow-lg transition-colors duration-300 whitespace-nowrap"
            >
              <span className="truncate">Find your perfect test</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Button>
            <Button
              size="lg"
              onClick={() => navigate("/compare")}
              className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none sm:w-64 min-w-0 px-4 bg-brand-pink hover:bg-brand-turquoise text-white hover:text-brand-navy text-sm sm:text-base font-semibold rounded-xl shadow-lg transition-colors duration-300 whitespace-nowrap"
            >
              <span className="truncate">Browse all tests</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};
export default CallToAction;
