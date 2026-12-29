import { ScheduledJobs } from "../scheduled-jobs";
import { SectionShell } from "../SectionShell";

export default function AutomationsSection() {
  return (
    <SectionShell title="Automation centre">
      <ScheduledJobs summary />
    </SectionShell>
  );
}
