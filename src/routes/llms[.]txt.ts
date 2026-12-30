import { createFileRoute } from "@tanstack/react-router";
import body from "@/discovery/llms.txt?raw";
import { discoveryFile } from "@/lib/server/discovery-file";

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: ({ request }) => discoveryFile(body, "text", request),
      HEAD: ({ request }) => discoveryFile(body, "text", request),
    },
  },
});
