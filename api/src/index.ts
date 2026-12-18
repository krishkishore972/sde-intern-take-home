import { app } from "./app.ts";

const port = Number(process.env.PORT ?? 8000);

app.listen(port, "0.0.0.0", () => {
  console.log(`Alcovia tools API listening on http://localhost:${port}`);
});
