import type { z } from "zod";

import { requireStudent } from "../policy.ts";
import { getProgressArgs } from "../schemas.ts";
import { serializeProgressLog } from "../serializers.ts";
import { formatDateOnly, parseDateOnly } from "../time.ts";
import type { Identity, State } from "../types.ts";
import { fail, success, type ToolResponse } from "./responses.ts";

export function handleGetProgress(
  state: State,
  identity: Identity,
  args: z.infer<typeof getProgressArgs>,
): ToolResponse {
  const student = requireStudent(state, identity, args.student_id);
  if (!student.ok) return fail(student.code, student.message);

  let fromDate: Date | null = null;
  let toDate: Date | null = null;

  if (args.from !== undefined) {
    fromDate = parseDateOnly(args.from);
    if (!fromDate) {
      return fail(
        "invalid_request",
        "from must be a valid date as YYYY-MM-DD or DD/MM/YYYY.",
      );
    }
  }
  if (args.to !== undefined) {
    toDate = parseDateOnly(args.to);
    if (!toDate) {
      return fail(
        "invalid_request",
        "to must be a valid date as YYYY-MM-DD or DD/MM/YYYY.",
      );
    }
  }
  if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
    return fail("invalid_request", "from must not be after to.");
  }

  const fromIso = fromDate ? formatDateOnly(fromDate) : null;
  const toIso = toDate ? formatDateOnly(toDate) : null;

  const entries = state.progressLogs
    .filter(
      (log) =>
        log.student_id === student.value.student_id &&
        (fromIso === null || log.date >= fromIso) &&
        (toIso === null || log.date <= toIso),
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id),
    )
    .map(serializeProgressLog);

  return success({ entries });
}
