import {
  afterAll,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  expectOk,
  startTestClient,
  type TestClient,
} from "./helpers.ts";

const DEFAULT_LOG_PATH = fileURLToPath(
  new URL("../../actions_log.jsonl", import.meta.url),
);

let client: TestClient;

beforeAll(async () => {
  client = await startTestClient();
});

afterAll(async () => {
  await client.close();
});

describe("default action log path", () => {
  test("actions write to repository-root actions_log.jsonl and reset empties it", async () => {
    const originalEnv = process.env.ACTIONS_LOG_PATH;
    const existedBefore = existsSync(DEFAULT_LOG_PATH);
    const originalContent = existedBefore
      ? readFileSync(DEFAULT_LOG_PATH, "utf8")
      : null;

    try {
      delete process.env.ACTIONS_LOG_PATH;

      await client.reset();
      expect(existsSync(DEFAULT_LOG_PATH)).toBe(true);
      expect(readFileSync(DEFAULT_LOG_PATH, "utf8")).toBe("");

      const task = expectOk(
        await client.call("escalate_to_coach", "P009", "parent", {
          student_id: "ST009",
          reason: "mentor_change",
          summary: "Default log path check.",
        }),
      ).task;
      expect(task.task_id).toBe("T-0001");

      const lines = readFileSync(DEFAULT_LOG_PATH, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line));
      expect(lines).toHaveLength(1);
      expect(lines[0].tool).toBe("escalate_to_coach");
      expect(lines[0].caller_id).toBe("P009");
      expect(lines[0].args.summary).toBe("Default log path check.");

      await client.reset();
      expect(readFileSync(DEFAULT_LOG_PATH, "utf8")).toBe("");
    } finally {
      if (originalEnv === undefined) {
        delete process.env.ACTIONS_LOG_PATH;
      } else {
        process.env.ACTIONS_LOG_PATH = originalEnv;
      }
      if (existedBefore && originalContent !== null) {
        writeFileSync(DEFAULT_LOG_PATH, originalContent, "utf8");
      } else {
        rmSync(DEFAULT_LOG_PATH, { force: true });
      }
    }
  });
});
