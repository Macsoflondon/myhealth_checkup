import type { FunctionInvokeOptions } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { AI_TOOL_COMPANY, requireAiConsent, type AiTool } from "./ai-consent";

/**
 * The one way to call an edge function that sends a visitor's words to an AI
 * company. It throws AiConsentRequiredError, and sends nothing, until the
 * visitor has agreed. Guard: src/lib/ci/__tests__/ai-consent.test.ts.
 */
export async function invokeAiTool<T = unknown>(
  tool: AiTool,
  options: FunctionInvokeOptions,
) {
  requireAiConsent(AI_TOOL_COMPANY[tool]);
  return supabase.functions.invoke<T>(tool, options);
}
