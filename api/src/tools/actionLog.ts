import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { ToolName } from "../schemas.ts";
import type { Identity, State } from "../types.ts";

const DEFAULT_ACTIONS_LOG_PATH = fileURLToPath(
  new URL("../../../actions_log.jsonl", import.meta.url),
);

function getActionsLogPath(): string {
  return process.env.ACTIONS_LOG_PATH
    ? resolve(process.env.ACTIONS_LOG_PATH)
    : DEFAULT_ACTIONS_LOG_PATH;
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
