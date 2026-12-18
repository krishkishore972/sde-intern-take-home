import type { Identity, Role, Session, State, Student } from "./types.ts";
import { normalizeId } from "./time.ts";

export type PolicyFailureCode = "forbidden" | "not_found";

export type PolicyResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: PolicyFailureCode; message: string };

/**
 * Resolves the authenticated caller into an identity and the set of students
 * they are allowed to read or act on. Caller ids are matched by role, so a
 * parent id cannot be used with role "teen" (or vice versa).
 */
export function authenticate(
  state: State,
  callerIdRaw: string,
  role: Role,
): PolicyResult<Identity> {
  const callerId = normalizeId(callerIdRaw);

  if (role === "teen") {
    const student = state.students.find((item) => item.student_id === callerId);
    if (!student) {
      return {
        ok: false,
        code: "forbidden",
        message: `Caller ${callerIdRaw} is not a known student.`,
      };
    }
    return {
      ok: true,
      value: {
        callerId,
        role,
        studentIds: new Set([student.student_id]),
      },
    };
  }

  if (role === "parent") {
    const parent = state.parents.find((item) => item.parent_id === callerId);
    if (!parent) {
      return {
        ok: false,
        code: "forbidden",
        message: `Caller ${callerIdRaw} is not a known parent.`,
      };
    }
    return {
      ok: true,
      value: {
        callerId,
        role,
        studentIds: new Set(parent.student_ids),
      },
    };
  }

  const coach = state.coaches.find((item) => item.coach_id === callerId);
  if (!coach) {
    return {
      ok: false,
      code: "forbidden",
      message: `Caller ${callerIdRaw} is not a known coach.`,
    };
  }
  return {
    ok: true,
    value: {
      callerId,
      role,
      studentIds: new Set(coach.student_ids),
    },
  };
}

/**
 * Returns the student only when the caller may access them. Existing students
 * outside the caller's scope are "forbidden"; unknown students are "not_found".
 */
export function requireStudent(
  state: State,
  identity: Identity,
  studentIdRaw: string,
): PolicyResult<Student> {
  const studentId = normalizeId(studentIdRaw);
  const student = state.students.find((item) => item.student_id === studentId);

  if (!student) {
    return {
      ok: false,
      code: "not_found",
      message: `Student ${studentIdRaw} was not found.`,
    };
  }

  if (!identity.studentIds.has(student.student_id)) {
    return {
      ok: false,
      code: "forbidden",
      message: "You are not allowed to access this student.",
    };
  }

  return { ok: true, value: student };
}

/** Returns the session only when the caller may access its student. */
export function requireSession(
  state: State,
  identity: Identity,
  sessionIdRaw: string,
): PolicyResult<Session> {
  const sessionId = normalizeId(sessionIdRaw);
  const session = state.sessions.find((item) => item.session_id === sessionId);

  if (!session) {
    return {
      ok: false,
      code: "not_found",
      message: `Session ${sessionIdRaw} was not found.`,
    };
  }

  const student = requireStudent(state, identity, session.student_id);
  if (!student.ok) {
    return {
      ok: false,
      code: "forbidden",
      message: "You are not allowed to access this session.",
    };
  }

  return { ok: true, value: session };
}
