import { z } from "zod";

import { toolArgSchemas, type ToolName } from "../schemas.ts";

interface ToolDefinition {
  name: ToolName;
  description: string;
  input_schema: Record<string, unknown>;
}

function toolDefinition(
  name: ToolName,
  description: string,
): ToolDefinition {
  return {
    name,
    description,
    input_schema: z.toJSONSchema(toolArgSchemas[name]) as Record<string, unknown>,
  };
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  toolDefinition(
    "list_students",
    "List the students the authenticated caller is allowed to view, optionally filtered by name. A teen can only see themself, a parent only their linked children, and a coach only their assigned students. Use this first when you need to resolve which student the caller means. Returns students with student_id, name, grade, coach_id and status; never includes phone numbers, emails or parent links. Errors: forbidden when the caller_id/role is not a valid identity or role mismatch; invalid_request for malformed arguments. A name with no match returns an empty list, not an error; never invent or guess a student.",
  ),
  toolDefinition(
    "get_roadmap",
    "Get a student's roadmap: goals and their milestones with status and due_date. Only allowed for the student themself, their parents, or their assigned coach; other callers get forbidden. Returns not_found if the student does not exist OR the student has no roadmap on file (e.g. a newly joined student) - do not assume an empty roadmap. Use list_students first if you do not know the student_id.",
  ),
  toolDefinition(
    "list_sessions",
    "List a student's one-to-one sessions sorted earliest first. 'upcoming' means start is at/after the programme's fixed current time (from meta.json, never the system clock), is not cancelled and has not already passed; 'past' means start is before the current time (even if the stored status still says scheduled). Use status omitted to list every session including cancelled ones. Only summary_for_family is returned as summary; private internal notes are never exposed. Only the student, their parents and their coach may view it; others get forbidden. Use the exact session_id returned here for reschedule_session.",
  ),
  toolDefinition(
    "get_progress",
    "Get dated coach progress-log entries for a student, oldest first. 'from' and 'to' are inclusive dates (YYYY-MM-DD preferred; DD/MM/YYYY is also accepted). Both are optional; omit for the full history. Dates in the output are normalized to YYYY-MM-DD. Only the student, their parents and their assigned coach may view it; others get forbidden. An invalid date or from later than to returns invalid_request. An empty list means no entries in that range - do not guess entries.",
  ),
  toolDefinition(
    "search_faqs",
    "Search the programme FAQs for entries that answer the caller's question. Results are ranked by relevance (the best matching entry first) and include faq_id, question, answer and updated_at. Duplicate/outdated FAQ answers are already resolved to the most recently updated version. Staff-only ('internal') FAQs are hidden from teens and parents and only visible to coaches; never reveal internal FAQ content to families. Returns an empty results list when no entry is relevant - never present an unrelated FAQ as the answer.",
  ),
  toolDefinition(
    "reschedule_session",
    "Move a scheduled, future session to a new time. The caller must be allowed to act for the session's student. Enforces real-world booking policy from the FAQs: the original session must be at least 12 hours away, the new time must be an ISO 8601 date-time with an explicit timezone offset at least 12 hours in the future, must not fall during the winter break (30 December to 3 January IST), must not overlap another scheduled session for the same student or mentor, and each student may be rescheduled at most 3 times per calendar month (Asia/Kolkata). A datetime without a timezone returns needs_clarification (ask the user for the offset); malformed/invalid values return invalid_request. The successful response returns the updated session and is saved for later calls and appended to actions_log.jsonl. If unsure which session or time the user means, ask rather than guessing.",
  ),
  toolDefinition(
    "escalate_to_coach",
    "Create a task for the student's assigned coach (resolved from the records, never chosen by the caller) with a short reason and summary. Caller must be the student, one of their parents, or their coach; others get forbidden. reason and summary must both be non-empty. Returns task_id, student_id, coach_id and reason, and records the action in actions_log.jsonl. Use this for concerns that need a human coach, such as requesting a mentor change or a scheduling issue; use log_feedback instead for general feedback.",
  ),
  toolDefinition(
    "log_feedback",
    "Record feedback or a complaint for a student. Caller must be the student, one of their parents, or their coach; others get forbidden. text must be non-empty. Returns feedback_id and student_id, and appends the action to actions_log.jsonl. This records the feedback for staff review and does not message anyone; use escalate_to_coach when a coach needs to act on a concern.",
  ),
];
