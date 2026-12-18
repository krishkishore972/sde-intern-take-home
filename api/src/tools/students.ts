import type { z } from "zod";

import { requireStudent } from "../policy.ts";
import { getRoadmapArgs, listStudentsArgs } from "../schemas.ts";
import { serializeRoadmap, serializeStudent } from "../serializers.ts";
import { normalizeSearchText } from "../time.ts";
import type { Identity, State } from "../types.ts";
import { fail, success, type ToolResponse } from "./responses.ts";

export function handleListStudents(
  state: State,
  identity: Identity,
  args: z.infer<typeof listStudentsArgs>,
): ToolResponse {
  const filter = args.name ? normalizeSearchText(args.name) : "";
  const students = state.students
    .filter(
      (student) =>
        identity.studentIds.has(student.student_id) &&
        (filter === "" || normalizeSearchText(student.name).includes(filter)),
    )
    .sort((a, b) => a.student_id.localeCompare(b.student_id))
    .map(serializeStudent);

  return success({ students });
}

export function handleGetRoadmap(
  state: State,
  identity: Identity,
  args: z.infer<typeof getRoadmapArgs>,
): ToolResponse {
  const student = requireStudent(state, identity, args.student_id);
  if (!student.ok) return fail(student.code, student.message);

  const roadmap = state.roadmaps.find(
    (item) => item.student_id === student.value.student_id,
  );
  if (!roadmap) {
    return fail(
      "not_found",
      `No roadmap is on file for student ${student.value.student_id}.`,
    );
  }

  return success(serializeRoadmap(roadmap));
}
