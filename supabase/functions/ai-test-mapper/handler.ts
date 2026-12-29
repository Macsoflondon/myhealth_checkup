// The test mapper, as Crux Control calls it.
//
// suggest  compares the next few unmapped tests with the closest master tests
//          and answers with one suggestion for each. It changes nothing.
// save     writes the mappings an admin ticked and confirmed, and only those.
//
// Until 29/12/2026 one press sent every unmapped test to the AI and wrote each
// match it scored 75 or more, with nobody asked and no link to the listing.
import type { AdminRefusal } from "../_shared/admin-access.ts";
import { adminCorsHeaders, adminJson } from "../_shared/admin-rpc.ts";
import { aiCallRow, type AiLogRow } from "../_shared/ai-log.ts";
import {
  CLAUDE_SONNET,
  claudeNextStep,
  type ClaudeJsonRequest,
  type ClaudeResult,
} from "../_shared/claude.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import { readJsonBody } from "../_shared/request-body.ts";
import type { MappingWrite } from "../promote-provider-tests/plan.ts";
import {
  MAPPER,
  MAPPER_PROMPT_VERSION,
  MAPPER_SCHEMA,
  MAPPER_SYSTEM,
  mapperMessage,
  planSave,
  readMatches,
  sortByRule,
  unmappedTests,
  type Catalogue,
  type MappingChoice,
  type Suggestion,
} from "./mapper.ts";

const MAX_TESTS = 20;
const MAX_CHOICES = 50;
/** The platform ends a request that has not answered after 150 seconds. */
const COMPARE_WITHIN_MS = 100_000;

export interface MapperDeps {
  verify: (authHeader: string) => Promise<AdminRefusal | null>;
  userId: (req: Request) => Promise<string | null>;
  catalogue: () => Promise<Catalogue>;
  /** Null when every row was written. */
  save: (rows: MappingWrite[]) => Promise<string | null>;
  recordSave: (
    userId: string | null,
    rows: MappingWrite[],
    problem: string | null,
  ) => Promise<void>;
  ask: <T>(request: ClaudeJsonRequest<T>) => Promise<ClaudeResult<T>>;
  log: (row: AiLogRow) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

/** The ticked mappings, or null when the list is not one this can act on. */
export function readChoices(value: unknown): MappingChoice[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CHOICES)
    return null;
  const choices: MappingChoice[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== "object" || entry === null) return null;
    const { test_id, master_id } = entry as Record<string, unknown>;
    if (!isUuid(test_id) || !isUuid(master_id)) return null;
    choices.push({ test_id, master_id });
  }
  return choices;
}

async function suggest(
  deps: MapperDeps,
  req: Request,
  body: Record<string, unknown>,
): Promise<Response> {
  const { limit, after } = body;
  if (
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_TESTS
  )
    return adminJson({ error: `Choose from 1 to ${MAX_TESTS} tests.` }, 400);
  if (after !== null && after !== undefined && !isUuid(after))
    return adminJson({ error: "The request is not valid." }, 400);

  const [catalogue, userId] = await Promise.all([
    deps.catalogue(),
    deps.userId(req),
  ]);
  const waiting = unmappedTests(catalogue);
  const ahead = isUuid(after)
    ? waiting.filter(({ id }) => id > after)
    : waiting;
  const batch = ahead.slice(0, limit);
  const { answered, questions } = sortByRule(batch, catalogue);

  let compared: Suggestion[] = [];
  if (questions.length > 0) {
    const result = await deps.ask({
      model: CLAUDE_SONNET,
      system: MAPPER_SYSTEM,
      user: mapperMessage(questions),
      schema: MAPPER_SCHEMA,
      effort: "medium",
      maxTokens: 16_000,
      timeoutMs: COMPARE_WITHIN_MS,
      parse: readMatches(questions),
    });
    await deps.log(
      aiCallRow(
        {
          jobType: MAPPER,
          promptVersion: MAPPER_PROMPT_VERSION,
          userId,
          metadata: { tests_compared: questions.length },
        },
        result,
      ),
    );
    if (!result.ok)
      return adminJson(
        {
          error: `${result.message} ${claudeNextStep(result.failure, result.route)} Nothing was changed.`,
        },
        503,
      );
    compared = result.value;
  }

  const byTest = new Map(
    [...answered, ...compared].map((item) => [item.test.id, item]),
  );
  const last = batch[batch.length - 1];
  return adminJson({
    suggestions: batch.flatMap(({ id }) => byTest.get(id) ?? []),
    unmapped: waiting.length,
    /** Pass it back as "after" for the tests that follow. */
    next: last && ahead.length > batch.length ? last.id : null,
  });
}

async function save(
  deps: MapperDeps,
  req: Request,
  body: Record<string, unknown>,
): Promise<Response> {
  const choices = readChoices(body["mappings"]);
  if (body["confirm"] !== true || !choices)
    return adminJson(
      {
        error: `Tick from 1 to ${MAX_CHOICES} suggestions and confirm them. Nothing was changed.`,
      },
      400,
    );
  const [catalogue, userId] = await Promise.all([
    deps.catalogue(),
    deps.userId(req),
  ]);
  const { rows, refused } = planSave(choices, catalogue);
  const problem = rows.length > 0 ? await deps.save(rows) : null;
  if (rows.length > 0) await deps.recordSave(userId, rows, problem);
  if (problem) throw new Error(problem);
  return adminJson({ saved: rows.length, refused });
}

export function createHandler(deps: MapperDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: adminCorsHeaders });
    if (req.method !== "POST") return adminJson({ error: "Use POST." }, 405);
    const refusal = await deps.verify(req.headers.get("Authorization") ?? "");
    if (refusal) return adminJson({ error: refusal.error }, refusal.status);

    const read = await readJsonBody(req);
    const body =
      read.ok && typeof read.value === "object" && read.value !== null
        ? (read.value as Record<string, unknown>)
        : {};
    try {
      if (body["action"] === "suggest") return await suggest(deps, req, body);
      if (body["action"] === "save") return await save(deps, req, body);
      // The page before 29/12/2026 sent no action and could write unasked.
      return adminJson(
        {
          error:
            "This page is older than the test mapper, so it is out of date. Reload it. If that does not help, publish the site in Lovable first. Nothing was changed.",
        },
        400,
      );
    } catch (error) {
      return internalErrorResponse(MAPPER, error, adminCorsHeaders);
    }
  };
}
