import { withAdminCors } from "../_shared/admin-cors.ts";
import { liveAdminRpc } from "../_shared/admin-rpc.ts";
import { createHandler } from "./handler.ts";

Deno.serve(withAdminCors(createHandler(liveAdminRpc)));
