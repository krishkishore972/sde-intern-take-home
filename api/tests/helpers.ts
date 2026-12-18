import { readFileSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { app } from "../src/app.ts";

export interface ApiSuccess {
  ok: true;
  data: any;
}

export interface ApiFailure {
  ok: false;
  error: { code: string; message: string };
}

export type ApiResponse = ApiSuccess | ApiFailure;

export interface RawResponse {
  status: number;
  body: any;
}

export interface TestClient {
  baseUrl: string;
  logPath: string;
  call(
    tool: string,
    callerId: string,
    role: string,
    args?: Record<string, unknown>,
  ): Promise<ApiResponse>;
  postRaw(path: string, body: string): Promise<RawResponse>;
  get(path: string): Promise<RawResponse>;
  reset(): Promise<void>;
  logLines(): any[];
  close(): Promise<void>;
}

/**
 * Starts the real Express app on an ephemeral port and points the action log
 * at a throwaway file so tests never touch the repository's actions_log.jsonl.
 */
export async function startTestClient(): Promise<TestClient> {
  const logPath = join(
    tmpdir(),
    `alcovia-actions-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.jsonl`,
  );
  process.env.ACTIONS_LOG_PATH = logPath;

  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not bind to a TCP port.");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request(
    path: string,
    init?: RequestInit,
  ): Promise<RawResponse> {
    const response = await fetch(`${baseUrl}${path}`, init);
    const text = await response.text();
    let body: any = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Leave non-JSON bodies as text so tests can assert on them.
    }
    return { status: response.status, body };
  }

  async function call(
    tool: string,
    callerId: string,
    role: string,
    args: Record<string, unknown> = {},
  ): Promise<ApiResponse> {
    const response = await request(`/tools/${tool}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ caller_id: callerId, role, args }),
    });
    return response.body as ApiResponse;
  }

  async function reset(): Promise<void> {
    const response = await request("/reset", { method: "POST" });
    if (!response.body?.ok) {
      throw new Error(`Reset failed: ${JSON.stringify(response.body)}`);
    }
  }

  function logLines(): any[] {
    try {
      return readFileSync(logPath, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  }

  async function close(): Promise<void> {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(logPath, { force: true });
  }

  return {
    baseUrl,
    logPath,
    call,
    postRaw: (path, body) =>
      request(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }),
    get: (path) => request(path),
    reset,
    logLines,
    close,
  };
}

/** Narrows a tool response and fails loudly if it was unexpectedly an error. */
export function expectOk(response: ApiResponse): any {
  if (!response.ok) {
    throw new Error(
      `Expected success, got ${response.error.code}: ${response.error.message}`,
    );
  }
  return response.data;
}

/** Narrows a tool response and returns the error code for comparison. */
export function errorCode(response: ApiResponse): string {
  if (response.ok) {
    throw new Error("Expected a failure response, got success.");
  }
  return response.error.code;
}
