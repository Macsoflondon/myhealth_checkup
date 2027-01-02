import { withAdminCors } from "../_shared/admin-cors.ts";
import { liveAdminRpc } from "../_shared/admin-rpc.ts";
import { createHandler } from "./handler.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "normalize-test-categories",
      createHandler(liveAdminRpc),
      "admins",
    ),
  ),
);
