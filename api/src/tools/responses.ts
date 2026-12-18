import type { z } from "zod";

import { formatZodError } from "../schemas.ts";
import type { ErrorCode } from "../types.ts";

export interface ToolSuccess {
  ok: true;
  data: unknown;
}

export interface ToolFailure {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export type ToolResponse = ToolSuccess | ToolFailure;

export function success(data: unknown): ToolSuccess {
  return { ok: true, data };
}

export function fail(code: ErrorCode, message: string): ToolFailure {
  return { ok: false, error: { code, message } };
}

export function invalidArgs(error: z.ZodError): ToolFailure {
  return fail("invalid_request", formatZodError(error));
}
