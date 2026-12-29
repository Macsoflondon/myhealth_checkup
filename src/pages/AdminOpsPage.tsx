import { Clock, Zap } from "lucide-react";
import { ScheduledJobs } from "@/components/control/scheduled-jobs";
import { ServerFunctions } from "@/components/control/server-functions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AdminOpsPage() {
  return (
    <Tabs defaultValue="cron">
      <TabsList>
        <TabsTrigger value="cron">
          <Clock className="mr-1 h-3 w-3" aria-hidden />
          Scheduled jobs
        </TabsTrigger>
        <TabsTrigger value="edge">
          <Zap className="mr-1 h-3 w-3" aria-hidden />
          Server functions
        </TabsTrigger>
      </TabsList>
      <TabsContent value="cron" className="mt-4">
        <ScheduledJobs summary />
      </TabsContent>
      <TabsContent value="edge" className="mt-4">
        <ServerFunctions hours={24} sort="failures" />
      </TabsContent>
    </Tabs>
  );
}
