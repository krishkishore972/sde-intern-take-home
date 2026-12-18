import type { z } from "zod";

import { requireStudent } from "../policy.ts";
import { escalateToCoachArgs } from "../schemas.ts";
import { serializeTask } from "../serializers.ts";
import type { Identity, State } from "../types.ts";
import { logAction } from "./actionLog.ts";
import { fail, success, type ToolResponse } from "./responses.ts";

export function handleEscalateToCoach(
  state: State,
  identity: Identity,
  args: z.infer<typeof escalateToCoachArgs>,
): ToolResponse {
  const studentResult = requireStudent(state, identity, args.student_id);
  if (!studentResult.ok) return fail(studentResult.code, studentResult.message);
  const student = studentResult.value;

  const coach = state.coaches.find(
    (item) => item.coach_id === student.coach_id,
  );
  if (!coach) {
    return fail(
      "not_found",
      `No coach is on file for student ${student.student_id}.`,
    );
  }

  const taskId = `T-${String(state.nextTaskSeq).padStart(4, "0")}`;
  state.nextTaskSeq += 1;
  const task = {
    task_id: taskId,
    student_id: student.student_id,
    coach_id: coach.coach_id,
    reason: args.reason,
    summary: args.summary,
  };
  state.tasks.push(task);

  const data = { task: serializeTask(task) };
  logAction(state, "escalate_to_coach", identity, args, data);
  return success(data);
}
