import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { readFileSync } from "node:fs";

import { startTestClient, type TestClient } from "./helpers.ts";

interface SampleCall {
  tool: string;
  request: { caller_id: string; role: string; args: Record<string, unknown> };
  response: unknown;
  note?: string;
}

const samples = JSON.parse(
  readFileSync(new URL("../../data/sample_calls.json", import.meta.url), "utf8"),
) as SampleCall[];

let client: TestClient;

beforeAll(async () => {
  client = await startTestClient();
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.reset();
});

describe("data/sample_calls.json contract", () => {
  for (const sample of samples) {
    test(`${sample.tool} matches the expected sample response`, async () => {
      const response = await client.call(
        sample.tool,
        sample.request.caller_id,
        sample.request.role,
        sample.request.args,
      );
      expect(response).toEqual(sample.response as any);
    });
  }
});
