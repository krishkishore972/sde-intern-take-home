import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type { ToolName } from "../schemas.ts";
import type { Identity, State } from "../types.ts";

function getActionsLogPath(): string {
  return process.env.ACTIONS_LOG_PATH
    ? resolve(process.env.ACTIONS_LOG_PATH)
    : resolve(process.cwd(), "actions_log.jsonl");
}

export function appendActionLog(entry: Record<string, unknown>): void {
  const path = getActionsLogPath();
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(entry)}\n`, "utf8");
}

export function clearActionLog(): void {
  const path = getActionsLogPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "", "utf8");
}

export function logAction(
  state: State,
  tool: ToolName,
  identity: Identity,
  args: unknown,
  result: unknown,
): void {
  appendActionLog({
    tool,
    caller_id: identity.callerId,
    role: identity.role,
    args,
    result,
    at: state.nowRaw,
  });
}
