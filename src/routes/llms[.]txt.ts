import { createFileRoute } from "@tanstack/react-router";
import file from "@/discovery/llms.txt?raw";
import { withCommissionLine } from "@/lib/affiliate/commission-disclosure";
import { discoveryFile } from "@/lib/server/discovery-file";

// The line on commission is worked out from the settings the booking links
// use, so the answer is right even if the file's own line is out of date.
const body = withCommissionLine(file);

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: ({ request }) => discoveryFile(body, "text", request),
      HEAD: ({ request }) => discoveryFile(body, "text", request),
    },
  },
});
