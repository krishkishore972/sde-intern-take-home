import type { z } from "zod";

import { requireStudent } from "../policy.ts";
import { logFeedbackArgs } from "../schemas.ts";
import { serializeFeedback } from "../serializers.ts";
import type { Identity, State } from "../types.ts";
import { logAction } from "./actionLog.ts";
import { fail, success, type ToolResponse } from "./responses.ts";

export function handleLogFeedback(
  state: State,
  identity: Identity,
  args: z.infer<typeof logFeedbackArgs>,
): ToolResponse {
  const studentResult = requireStudent(state, identity, args.student_id);
  if (!studentResult.ok) return fail(studentResult.code, studentResult.message);

  const feedbackId = `FB-${String(state.nextFeedbackSeq).padStart(4, "0")}`;
  state.nextFeedbackSeq += 1;
  const feedback = {
    feedback_id: feedbackId,
    student_id: studentResult.value.student_id,
    text: args.text,
  };
  state.feedback.push(feedback);

  const data = { feedback: serializeFeedback(feedback) };
  logAction(state, "log_feedback", identity, args, data);
  return success(data);
}
