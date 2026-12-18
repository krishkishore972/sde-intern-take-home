import express from "express";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, data: { status: "up" } });
});

app.use((_req, res) => {
  res.status(404).json({
    ok: false,
    error: { code: "not_found", message: "Route not found." },
  });
});
