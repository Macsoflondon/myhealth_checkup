import { AiLeftOutCard } from "@/components/admin/ai-left-out-card";
import { ClinicalSafetyDashboard } from "@/components/admin/ClinicalSafetyDashboard";

export default function AdminClinicalSafetyPage() {
  return (
    <div className="space-y-6">
      <ClinicalSafetyDashboard />
      <AiLeftOutCard />
    </div>
  );
}
