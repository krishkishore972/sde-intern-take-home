import { getState } from "../data.ts";
import { authenticate } from "../policy.ts";
import {
  escalateToCoachArgs,
  getProgressArgs,
  getRoadmapArgs,
  isToolName,
  listSessionsArgs,
  listStudentsArgs,
  logFeedbackArgs,
  rescheduleSessionArgs,
  searchFaqsArgs,
  type ToolRequest,
} from "../schemas.ts";
import { handleEscalateToCoach } from "./coachTask.ts";
import { handleSearchFaqs } from "./faqs.ts";
import { handleLogFeedback } from "./feedback.ts";
import { handleGetProgress } from "./progress.ts";
import { fail, invalidArgs, type ToolResponse } from "./responses.ts";
import { handleListSessions, handleRescheduleSession } from "./sessions.ts";
import { handleGetRoadmap, handleListStudents } from "./students.ts";

export { TOOL_DEFINITIONS } from "./definitions.ts";

export function executeTool(
  name: string,
  request: ToolRequest,
): ToolResponse {
  if (!isToolName(name)) {
    return fail("not_found", `Tool ${name} was not found.`);
  }

  const state = getState();
  const auth = authenticate(state, request.caller_id, request.role);
  if (!auth.ok) return fail(auth.code, auth.message);
  const identity = auth.value;

  switch (name) {
    case "list_students": {
      const parsed = listStudentsArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleListStudents(state, identity, parsed.data);
    }
    case "get_roadmap": {
      const parsed = getRoadmapArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleGetRoadmap(state, identity, parsed.data);
    }
    case "list_sessions": {
      const parsed = listSessionsArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleListSessions(state, identity, parsed.data);
    }
    case "get_progress": {
      const parsed = getProgressArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleGetProgress(state, identity, parsed.data);
    }
    case "search_faqs": {
      const parsed = searchFaqsArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleSearchFaqs(state, identity, parsed.data);
    }
    case "reschedule_session": {
      const parsed = rescheduleSessionArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleRescheduleSession(state, identity, parsed.data);
    }
    case "escalate_to_coach": {
      const parsed = escalateToCoachArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleEscalateToCoach(state, identity, parsed.data);
    }
    case "log_feedback": {
      const parsed = logFeedbackArgs.safeParse(request.args);
      if (!parsed.success) return invalidArgs(parsed.error);
      return handleLogFeedback(state, identity, parsed.data);
    }
  }
}
