import { liveAdminRpc } from "../_shared/admin-rpc.ts";
import { createHandler } from "./handler.ts";

Deno.serve(createHandler(liveAdminRpc));
