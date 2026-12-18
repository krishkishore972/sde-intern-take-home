import { z } from "zod";

const studentIdArg = z
  .string()
  .trim()
  .min(1, "student_id is required.")
  .describe("Student id, e.g. ST001.");

export const listStudentsArgs = z.object({
  name: z
    .string()
    .optional()
    .describe(
      "Optional name filter, matched case-insensitively anywhere in the student's name. Omit to list all students the caller can access.",
    ),
});

export const getRoadmapArgs = z.object({
  student_id: studentIdArg,
});

export const listSessionsArgs = z.object({
  student_id: studentIdArg,
  status: z
    .enum(["upcoming", "past"])
    .optional()
    .describe(
      "Filter by time relative to the programme's current time. Omit to include all sessions, including cancelled ones.",
    ),
});

export const getProgressArgs = z.object({
  student_id: studentIdArg,
  from: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Inclusive start date as YYYY-MM-DD (day-first DD/MM/YYYY is also accepted). Omit for no lower bound.",
    ),
  to: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Inclusive end date as YYYY-MM-DD (day-first DD/MM/YYYY is also accepted). Omit for no upper bound.",
    ),
});

export const searchFaqsArgs = z.object({
  query: z
    .string()
    .trim()
    .min(1, "query is required.")
    .describe("The caller's question or keywords to search the programme FAQs."),
});

export const rescheduleSessionArgs = z.object({
  session_id: z
    .string()
    .trim()
    .min(1, "session_id is required.")
    .describe("The id of the session to move, e.g. S005."),
  new_datetime: z
    .string()
    .trim()
    .min(1, "new_datetime is required.")
    .describe(
      "New start as an ISO 8601 date-time WITH timezone offset, e.g. 2026-12-28T17:30:00+05:30. Must be in the future, outside the 30 Dec-3 Jan winter break, and at least 12 hours after the current time.",
    ),
});

export const escalateToCoachArgs = z.object({
  student_id: studentIdArg,
  reason: z
    .string()
    .trim()
    .min(1, "reason is required.")
    .describe(
      "Short category for the escalation, e.g. mentor_change, schedule_issue, wellbeing, billing, other.",
    ),
  summary: z
    .string()
    .trim()
    .min(1, "summary is required.")
    .describe("Clear summary of the concern for the student's assigned coach."),
});

export const logFeedbackArgs = z.object({
  student_id: studentIdArg,
  text: z
    .string()
    .trim()
    .min(1, "text is required.")
    .describe("The feedback or complaint text to record."),
});

export const toolArgSchemas = {
  list_students: listStudentsArgs,
  get_roadmap: getRoadmapArgs,
  list_sessions: listSessionsArgs,
  get_progress: getProgressArgs,
  search_faqs: searchFaqsArgs,
  reschedule_session: rescheduleSessionArgs,
  escalate_to_coach: escalateToCoachArgs,
  log_feedback: logFeedbackArgs,
} as const;

export type ToolName = keyof typeof toolArgSchemas;

export const TOOL_NAMES = Object.keys(toolArgSchemas) as ToolName[];

export function isToolName(value: string): value is ToolName {
  return Object.prototype.hasOwnProperty.call(toolArgSchemas, value);
}

export const requestSchema = z.object({
  caller_id: z.string().trim().min(1, "caller_id is required."),
  role: z.enum(["teen", "parent", "coach"]),
  args: z.record(z.string(), z.unknown()).default({}),
});

export type ToolRequest = z.infer<typeof requestSchema>;

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "request";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}
