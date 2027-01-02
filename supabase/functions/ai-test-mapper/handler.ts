// The test mapper, as Crux Control calls it.
//
// suggest  compares the next few tests that sit alone on their master test with
//          the closest tests of other providers, and answers with one
//          suggestion for each. It changes nothing.
// save     moves one test to the master test an admin approved. The database
//          writes the new link, ends the old one and logs both in one step.
//
// Until 29/12/2026 one press sent every unmapped test to the AI and wrote each
// match it scored 75 or more, with nobody asked and no link to the listing.
import {
  adminJson,
  runAdminRpc,
  type AdminRpcDeps,
} from "../_shared/admin-rpc.ts";
import { aiCallRow, type AiLogRow } from "../_shared/ai-log.ts";
import {
  CLAUDE_SONNET,
  claudeNextStep,
  type ClaudeJsonRequest,
  type ClaudeResult,
} from "../_shared/claude.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import { readJsonBody } from "../_shared/request-body.ts";
import { MAPPER_ANSWER_SHAPE } from "../_shared/test-mapper-shape.ts";
import {
  MAPPER,
  MAPPER_PROMPT_VERSION,
  MAPPER_SCHEMA,
  MAPPER_SYSTEM,
  groupsOf,
  mapperMessage,
  readMatches,
  singleTests,
  sortByRule,
  whyNoMove,
  type Catalogue,
  type Move,
  type Suggestion,
} from "./mapper.ts";

const MAX_TESTS = 20;
/** The platform ends a request that has not answered after 150 seconds. */
const COMPARE_WITHIN_MS = 100_000;

export interface MapperDeps extends AdminRpcDeps {
  userId: (req: Request) => Promise<string | null>;
  catalogue: () => Promise<Catalogue>;
  ask: <T>(request: ClaudeJsonRequest<T>) => Promise<ClaudeResult<T>>;
  log: (row: AiLogRow) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

/** The move to make, or null when the request does not name one. */
export function readMove(body: Record<string, unknown>): Move | null {
  const { test_id, from_id, to_id } = body;
  return isUuid(test_id) && isUuid(from_id) && isUuid(to_id)
    ? { test_id, from_id, to_id }
    : null;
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
  const groups = groupsOf(catalogue);
  const waiting = singleTests(groups);
  const ahead = isUuid(after)
    ? waiting.filter(({ listing }) => listing.id > after)
    : waiting;
  const batch = ahead.slice(0, limit);
  const { answered, questions } = sortByRule(batch, groups);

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
    suggestions: batch.flatMap(({ listing }) => byTest.get(listing.id) ?? []),
    /** Pass it back as "after" for the tests that follow. */
    next: last && ahead.length > batch.length ? last.listing.id : null,
  });
}

async function save(
  deps: MapperDeps,
  req: Request,
  body: Record<string, unknown>,
): Promise<Response> {
  const move = readMove(body);
  if (body["confirm"] !== true || !move)
    return adminJson(
      { error: "Choose one suggestion and confirm it. Nothing was changed." },
      400,
    );
  const refused = whyNoMove(move, await deps.catalogue());
  if (refused)
    return adminJson({ error: `${refused} Nothing was changed.` }, 400);
  return runAdminRpc(
    deps,
    MAPPER,
    req.headers.get("Authorization") ?? "",
    "admin_set_test_master",
    { p_test_id: move.test_id, p_from: move.from_id, p_to: move.to_id },
  );
}

const OUT_OF_DATE =
  "This page is older than the test mapper, so it is out of date. Reload it. If that does not help, publish the site in Lovable first. Nothing was changed.";

export function createHandler(deps: MapperDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return adminJson({ error: "Use POST." }, 405);
    const refusal = await deps.verify(req.headers.get("Authorization") ?? "");
    if (refusal) return adminJson({ error: refusal.error }, refusal.status);

    const read = await readJsonBody(req);
    const body =
      read.ok && typeof read.value === "object" && read.value !== null
        ? (read.value as Record<string, unknown>)
        : {};
    try {
      // A page published before this function reads an answer it no longer
      // gives: it would ask Claude, spend the credits and then fail to read
      // the reply. The page before 29/12/2026 sent no action and could write
      // unasked. Both are told here, before anything is read or asked.
      if (body["shape"] !== MAPPER_ANSWER_SHAPE)
        return adminJson({ error: OUT_OF_DATE }, 400);
      if (body["action"] === "suggest") return await suggest(deps, req, body);
      if (body["action"] === "save") return await save(deps, req, body);
      return adminJson({ error: OUT_OF_DATE }, 400);
    } catch (error) {
      return internalErrorResponse(MAPPER, error, {});
    }
  };
}
