import fs from "node:fs";
import path from "node:path";
import { z } from "zod/v4";
import { clean, hash } from "../core/index.ts";
import type { Observation } from "../core/activity.ts";
import { hookClients } from "./integrations.ts";

const payload = z.object({
  hook_event_name: z.string(),
  cwd: z.string().optional(),
  session_id: z.string().optional(),
  tool_use_id: z.string().optional(),
  turn_id: z.string().optional(),
  prompt: z.string().optional(),
  tool_name: z.string().optional(),
  tool_input: z
    .object({
      command: z.string().optional(),
      cmd: z.string().optional(),
      workdir: z.string().optional(),
      cwd: z.string().nullable().optional(),
    })
    .optional(),
  error: z.string().optional(),
  is_interrupt: z.boolean().optional(),
  tool_response: z.unknown(),
  tool_response_details: z.object({ result: z.unknown() }).nullish(),
});

function objective(prompt: string) {
  const first = prompt
    .trim()
    .split(/\r?\n|[.!?]\s/)[0]
    .trim();
  if (
    /^(?:please )?(?:run|rerun) (?:the )?(?:tests?|checks?|build|lint)\b/i.test(
      first,
    )
  )
    return;
  if (
    !/^(?:please\s+)?(?:add|build|create|implement|fix|update|debug|investigate|test|refactor|remove|replace|migrate|support|write|design|integrate|improve|make|change|repair|resolve|extend|port|optimize)\s+\S/i.test(
      first,
    )
  )
    return;
  if (
    /password|credential|authorization|secret|private key|api[_ -]?key|bearer|token|[<>\x00-\x1f]/i.test(
      first,
    ) ||
    clean(first) !== first
  )
    return;
  return first.slice(0, 180);
}

// Accept exit metadata, never a success-looking line from a test's stdout.
function exitCode(response: unknown) {
  if (!response || typeof response !== "object") return;
  const result = response as Record<string, unknown>;
  const code =
    result.exit_code ??
    result.exitCode ??
    result.exit_status ??
    (result.metadata as Record<string, unknown> | undefined)?.exit_code;
  if (typeof code === "number" && Number.isSafeInteger(code)) return code;
}

// Claude Code splits outcomes across two events. A finished command has no code
// field, and a failed one starts its error with the exit code.
function claudeExit(event: z.infer<typeof payload>) {
  if (event.hook_event_name === "PostToolUseFailure") {
    const code = event.error?.match(/^Exit code (\d{1,3})(?:\r?\n|$)/)?.[1];
    return event.is_interrupt || !code ? undefined : Number(code);
  }
  const result = event.tool_response;
  if (!result || typeof result !== "object") return;
  const { interrupted, backgroundTaskId, returnCodeInterpretation } =
    result as Record<string, unknown>;
  if (interrupted === false && !backgroundTaskId && !returnCodeInterpretation)
    return 0;
}

// Codex can send just the shell's stdout. Keep reporter evidence distinct
// from process metadata. Ambiguous, partial and skipped-only runs stay unknown.
function nodeReport(output: unknown) {
  if (typeof output !== "string") return;
  const lines = output.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
  const starts = lines.flatMap((line, i) =>
    /^(?:ℹ|#) tests \d+$/.test(line) ? [i] : [],
  );
  if (starts.length !== 1) return;
  const start = starts[0];
  const counts = [
    "tests",
    "suites",
    "pass",
    "fail",
    "cancelled",
    "skipped",
    "todo",
  ].map((name, i) => {
    const match = lines[start + i]?.match(
      new RegExp("^(?:ℹ|#) " + name + " (\\d{1,9})$"),
    );
    return match ? Number(match[1]) : NaN;
  });
  const [total, , passed, failed, cancelled, skipped, todo] = counts;
  if (
    counts.some(Number.isNaN) ||
    total !== passed + failed + cancelled + skipped + todo ||
    !/^(?:ℹ|#) duration_ms [\d.]+$/.test(lines[start + 7] ?? "")
  )
    return;
  if (failed || cancelled) return "failed";
  if (passed && lines.slice(start + 8).every((line) => !line.trim()))
    return "passed";
}

export async function parseHook(
  name: string,
): Promise<Observation | undefined> {
  const client = hookClients.find((known) => known === name);
  if (!client) return;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > 524288) return;
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const event = payload.parse(
    raw
      ? JSON.parse(raw)
      : {
          hook_event_name: "UserPromptSubmit",
          prompt: client === "kiro" ? process.env.USER_PROMPT : undefined,
        },
  );
  const cwd = event.cwd ?? process.cwd();
  const relative = path.relative(process.cwd(), fs.realpathSync(cwd));
  if (relative.startsWith("..") || path.isAbsolute(relative)) return;
  const key =
    event.hook_event_name === "UserPromptSubmit"
      ? event.turn_id
      : event.tool_use_id;
  const id = key
    ? hash(
        JSON.stringify([client, event.session_id, event.hook_event_name, key]),
      )
    : undefined;
  if (event.hook_event_name === "UserPromptSubmit") {
    const goal = objective(event.prompt ?? "");
    if (goal) return { client, id, goal };
    return;
  }
  if (
    !(
      event.hook_event_name === "PostToolUse" ||
      (client === "claude" && event.hook_event_name === "PostToolUseFailure")
    ) ||
    !["Bash", "shell", "execute_bash", "exec_command"].includes(
      event.tool_name ?? "",
    )
  )
    return;
  const command = (
    event.tool_input?.command ??
    event.tool_input?.cmd ??
    ""
  ).trim();
  // Never store arbitrary shell text, output, arguments or environment variables.
  const code =
    (client === "kiro"
      ? exitCode(event.tool_response_details?.result)
      : client === "claude"
        ? claudeExit(event)
        : undefined) ?? exitCode(event.tool_response);

  if (
    code === 0 &&
    /^git (?:switch|checkout) (?:-[cb] )?[\w./-]+$/.test(command)
  )
    return { client, id, switched: true };
  if (
    !/^(?:(?:npm|pnpm|yarn|bun) (?:run )?(?:test(?::(?:unit|integration|e2e))?|check|lint|build|typecheck)|node --test|pytest|python3? -m pytest|cargo (?:test|check|build)|go test \.\/\.\.\.|vitest run|jest)$/.test(
      command,
    )
  )
    return;
  const dir = fs.realpathSync(
    path.resolve(
      cwd,
      event.tool_input?.workdir ?? event.tool_input?.cwd ?? ".",
    ),
  );
  if (path.relative(process.cwd(), dir).startsWith("..")) return;
  const scope = hash(dir);
  const report =
    code === undefined && command === "node --test"
      ? nodeReport(event.tool_response)
      : undefined;
  return { client, id, command, code: code ?? null, scope, report };
}
