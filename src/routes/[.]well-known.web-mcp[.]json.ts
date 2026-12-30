import { createFileRoute } from "@tanstack/react-router";
import body from "@/discovery/web-mcp.json?raw";
import { discoveryFile } from "@/lib/server/discovery-file";

export const Route = createFileRoute("/.well-known/web-mcp.json")({
  server: {
    handlers: {
      GET: ({ request }) => discoveryFile(body, "json", request),
      HEAD: ({ request }) => discoveryFile(body, "json", request),
    },
  },
});
