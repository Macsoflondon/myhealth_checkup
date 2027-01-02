import { createFileRoute } from "@tanstack/react-router";
import file from "@/discovery/llms.txt?raw";
import { withCommissionLine } from "@/lib/affiliate/commission-disclosure";
import { discoveryFile } from "@/lib/server/discovery-file";
import { withReplyTimeLine } from "../../supabase/functions/_shared/reply-time";

// The line on commission is worked out from the settings the booking links
// use, and the complaints line from the one reply time, so the answer is
// right even if the file's own lines are out of date.
const body = withReplyTimeLine(withCommissionLine(file));

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: ({ request }) => discoveryFile(body, "text", request),
      HEAD: ({ request }) => discoveryFile(body, "text", request),
    },
  },
});
