import type { z } from "zod";

import { requireSession, requireStudent } from "../policy.ts";
import {
  listSessionsArgs,
  rescheduleSessionArgs,
} from "../schemas.ts";
import { serializeSession } from "../serializers.ts";
import {
  addMinutes,
  formatIST,
  isWinterBreakIST,
  istMonthKey,
  parseStrictDateTime,
} from "../time.ts";
import type { Identity, State } from "../types.ts";
import { logAction } from "./actionLog.ts";
import { fail, success, type ToolResponse } from "./responses.ts";

export function handleListSessions(
  state: State,
  identity: Identity,
  args: z.infer<typeof listSessionsArgs>,
): ToolResponse {
  const student = requireStudent(state, identity, args.student_id);
  if (!student.ok) return fail(student.code, student.message);

  const rows = state.sessions
    .filter((session) => session.student_id === student.value.student_id)
    .map((session) => {
      const parsed = parseStrictDateTime(session.start);
      if (!parsed.ok) {
        throw new Error(`Session ${session.session_id} has an invalid start.`);
      }
      return { session, startMs: parsed.date.getTime() };
    })
    .filter(({ session, startMs }) => {
      if (!args.status) return true;
      if (session.status === "cancelled") return false;
      if (args.status === "upcoming") return startMs >= state.now.getTime();
      return startMs < state.now.getTime();
    })
    .sort(
      (a, b) =>
        a.startMs - b.startMs ||
        a.session.session_id.localeCompare(b.session.session_id),
    )
    .map(({ session }) => serializeSession(session));

  return success({ sessions: rows });
}

export function handleRescheduleSession(
  state: State,
  identity: Identity,
  args: z.infer<typeof rescheduleSessionArgs>,
): ToolResponse {
  const sessionResult = requireSession(state, identity, args.session_id);
  if (!sessionResult.ok) return fail(sessionResult.code, sessionResult.message);
  const session = sessionResult.value;

  const parsedNew = parseStrictDateTime(args.new_datetime);
  if (!parsedNew.ok) {
    if (parsedNew.reason === "needs_timezone") {
      return fail(
        "needs_clarification",
        "Please provide new_datetime with a timezone offset, e.g. 2026-12-28T17:30:00+05:30.",
      );
    }
    return fail(
      "invalid_request",
      "new_datetime must be a valid ISO 8601 date-time with a timezone offset.",
    );
  }
  const newStart = parsedNew.date;

  if (session.status !== "scheduled") {
    return fail(
      "invalid_request",
      `Session ${session.session_id} is ${session.status} and can only be rescheduled while scheduled.`,
    );
  }

  const parsedOld = parseStrictDateTime(session.start);
  if (!parsedOld.ok) {
    throw new Error(`Session ${session.session_id} has an invalid start.`);
  }
  const oldStart = parsedOld.date;
  const nowMs = state.now.getTime();
  const twelveHoursMs = 12 * 60 * 60 * 1000;

  if (oldStart.getTime() <= nowMs) {
    return fail("invalid_request", "Past sessions cannot be rescheduled.");
  }
  if (oldStart.getTime() - nowMs < twelveHoursMs) {
    return fail(
      "invalid_request",
      "Sessions need at least 12 hours' notice to be rescheduled.",
    );
  }
  if (newStart.getTime() <= nowMs) {
    return fail("invalid_request", "The new time must be in the future.");
  }
  if (newStart.getTime() === oldStart.getTime()) {
    return fail(
      "invalid_request",
      "The new time is the same as the current session time.",
    );
  }
  if (newStart.getTime() - nowMs < twelveHoursMs) {
    return fail(
      "invalid_request",
      "The new time must be at least 12 hours from now.",
    );
  }
  if (isWinterBreakIST(newStart)) {
    return fail(
      "invalid_request",
      "Sessions cannot be scheduled during the winter break (30 December to 3 January).",
    );
  }

  const currentMonth = istMonthKey(state.now);
  const reschedulesThisMonth = state.reschedules.filter(
    (item) =>
      item.student_id === session.student_id && item.month === currentMonth,
  ).length;
  if (reschedulesThisMonth >= 3) {
    return fail(
      "invalid_request",
      "This student has already reached the limit of 3 reschedules this month.",
    );
  }

  const newEnd = addMinutes(newStart, session.duration_min);
  const hasConflict = state.sessions.some((other) => {
    if (
      other.session_id === session.session_id ||
      other.status === "cancelled" ||
      (other.student_id !== session.student_id &&
        other.mentor_id !== session.mentor_id)
    ) {
      return false;
    }
    const parsedOther = parseStrictDateTime(other.start);
    if (!parsedOther.ok) return false;
    const otherStart = parsedOther.date;
    const otherEnd = addMinutes(otherStart, other.duration_min);
    return (
      newStart.getTime() < otherEnd.getTime() &&
      otherStart.getTime() < newEnd.getTime()
    );
  });
  if (hasConflict) {
    return fail(
      "invalid_request",
      "The new time overlaps another scheduled session for this student or mentor.",
    );
  }

  session.start = formatIST(newStart);
  state.reschedules.push({
    student_id: session.student_id,
    month: currentMonth,
  });

  const data = { session: serializeSession(session) };
  logAction(state, "reschedule_session", identity, args, data);
  return success(data);
}
