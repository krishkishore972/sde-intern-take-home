import express, { type NextFunction, type Request, type Response } from "express";

import { resetState } from "./data.ts";
import { formatZodError, requestSchema } from "./schemas.ts";
import { clearActionLog } from "./tools/actionLog.ts";
import { executeTool, TOOL_DEFINITIONS } from "./tools/index.ts";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, data: { status: "up" } });
});

app.get("/tools", (_req, res) => {
  res.json({ tools: TOOL_DEFINITIONS });
});

app.post("/reset", (_req, res) => {
  resetState();
  clearActionLog();
  res.json({ ok: true, data: { reset: true } });
});

app.post("/tools/:name", (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.json({
      ok: false,
      error: {
        code: "invalid_request",
        message: formatZodError(parsed.error),
      },
    });
    return;
  }

  res.json(executeTool(req.params.name, parsed.data));
});

app.use((_req, res) => {
  res.status(404).json({
    ok: false,
    error: { code: "not_found", message: "Route not found." },
  });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const isBodyParseError =
    err instanceof SyntaxError &&
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    (err as { status?: unknown }).status === 400;

  res.status(isBodyParseError ? 400 : 500).json({
    ok: false,
    error: {
      code: "invalid_request",
      message: isBodyParseError
        ? "Malformed JSON request body."
        : "The request could not be processed.",
    },
  });
});
