import { supabase } from "@/integrations/supabase/client";
import {
  describeMapperFailure,
  parseMappingResult,
  type MapperFailure,
  type MappingResult,
} from "@/lib/admin/test-mapper-result";

export type MapperKeyState = "configured" | "missing" | "unknown";

export interface MapperRunInput {
  dryRun: boolean;
  batchSize: number;
  confidenceThreshold: number;
}

export type MapperRunOutcome =
  | { ok: true; result: MappingResult }
  | ({ ok: false } & MapperFailure);

/** Status and JSON body of a failed functions.invoke call, when it has one. */
async function failureDetails(
  error: unknown,
): Promise<{ status: number | null; body: unknown }> {
  const context =
    error !== null && typeof error === "object" && "context" in error
      ? error.context
      : null;
  if (!(context instanceof Response)) return { status: null, body: null };
  const body: unknown = await context
    .clone()
    .json()
    .catch(() => null);
  return { status: context.status, body };
}

/**
 * Asks the mapper whether its OpenAI key is set. The check maps nothing.
 * "unknown" when the function cannot say, such as a deployment that does not
 * know the check yet: batchSize 0 makes that deployment refuse the request
 * instead of starting a run.
 */
export async function checkMapperKey(): Promise<MapperKeyState> {
  try {
    const { data, error } = await supabase.functions.invoke("ai-test-mapper", {
      body: { check: true, batchSize: 0 },
    });
    if (error) return "unknown";
    const configured =
      data !== null && typeof data === "object"
        ? (data as Record<string, unknown>)["openai_configured"]
        : undefined;
    return configured === true
      ? "configured"
      : configured === false
        ? "missing"
        : "unknown";
  } catch {
    return "unknown";
  }
}

/** Runs the mapper. Never throws: every failure comes back with a message. */
export async function runTestMapper(
  input: MapperRunInput,
): Promise<MapperRunOutcome> {
  try {
    const { data, error } = await supabase.functions.invoke("ai-test-mapper", {
      body: input,
    });
    if (error) {
      const { status, body } = await failureDetails(error);
      return { ok: false, ...describeMapperFailure(status, body) };
    }
    const result = parseMappingResult(data);
    if (!result) return { ok: false, ...describeMapperFailure(200, data) };
    return { ok: true, result };
  } catch {
    return { ok: false, ...describeMapperFailure(null, null) };
  }
}

export const testMapperApi = { checkMapperKey, runTestMapper };
