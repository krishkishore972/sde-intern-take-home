import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type {
  Coach,
  Faq,
  Milestone,
  Parent,
  ProgressLog,
  Roadmap,
  Session,
  State,
  Student,
} from "./types.ts";
import {
  formatDateOnly,
  formatIST,
  normalizeId,
  normalizeSearchText,
  parseDateOnly,
  parseStrictDateTime,
} from "./time.ts";

const DEFAULT_DATA_DIR = fileURLToPath(new URL("../../data/", import.meta.url));

function getDataDir(): string {
  return process.env.DATA_DIR
    ? resolve(process.env.DATA_DIR)
    : DEFAULT_DATA_DIR;
}

function readJson<T>(dataDir: string, file: string): T {
  const raw = readFileSync(resolve(dataDir, file), "utf8");
  return JSON.parse(raw) as T;
}

// JSON is read as the domain types, then mapped below so only the kept fields
// survive and values (IDs, dates, names) are normalized.

function cleanStudentName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word) => {
      if (!word) return word;
      return word === word.toLowerCase()
        ? word.charAt(0).toUpperCase() + word.slice(1)
        : word;
    })
    .join(" ");
}

function normalizeStudent(raw: Student): Student {
  return {
    student_id: normalizeId(raw.student_id),
    name: cleanStudentName(raw.name),
    grade: raw.grade,
    coach_id: normalizeId(raw.coach_id),
    status: raw.status,
  };
}

function normalizeParent(raw: Parent): Parent {
  return {
    parent_id: normalizeId(raw.parent_id),
    student_ids: raw.student_ids.map(normalizeId),
  };
}

function normalizeCoach(raw: Coach): Coach {
  return {
    coach_id: normalizeId(raw.coach_id),
    student_ids: raw.student_ids.map(normalizeId),
  };
}

function normalizeMilestone(raw: Milestone): Milestone {
  return {
    milestone_id: raw.milestone_id,
    title: raw.title,
    status: raw.status,
    due_date: raw.due_date,
  };
}

function normalizeRoadmap(raw: Roadmap): Roadmap {
  return {
    student_id: normalizeId(raw.student_id),
    updated_at: raw.updated_at,
    goals: raw.goals.map((goal) => ({
      goal_id: goal.goal_id,
      title: goal.title,
      milestones: goal.milestones.map(normalizeMilestone),
    })),
  };
}

function normalizeSession(raw: Session): Session {
  const parsedStart = parseStrictDateTime(raw.start);
  if (!parsedStart.ok) {
    throw new Error(
      `Session ${raw.session_id} has an invalid start timestamp: ${raw.start}`,
    );
  }
  return {
    session_id: normalizeId(raw.session_id),
    student_id: normalizeId(raw.student_id),
    mentor_id: normalizeId(raw.mentor_id),
    mentor_name: raw.mentor_name,
    type: raw.type,
    start: formatIST(parsedStart.date),
    duration_min: raw.duration_min,
    status: raw.status,
    summary_for_family:
      raw.summary_for_family && raw.summary_for_family.trim() !== ""
        ? raw.summary_for_family
        : null,
  };
}

function normalizeProgressLog(raw: ProgressLog): ProgressLog {
  const parsedDate = parseDateOnly(raw.date);
  if (!parsedDate) {
    throw new Error(`Log ${raw.log_id} has an invalid date: ${raw.date}`);
  }
  return {
    log_id: raw.log_id,
    student_id: normalizeId(raw.student_id),
    date: formatDateOnly(parsedDate),
    text: raw.text,
  };
}

function normalizeFaq(raw: Faq): Faq {
  return {
    faq_id: raw.faq_id,
    question: raw.question,
    answer: raw.answer,
    audience: raw.audience,
    updated_at: raw.updated_at,
  };
}

function dedupeSessions(sessions: Session[]): Session[] {
  const seen = new Set<string>();
  const unique: Session[] = [];
  for (const session of sessions) {
    const key = JSON.stringify([
      session.session_id,
      session.student_id,
      session.mentor_id,
      session.mentor_name,
      session.type,
      session.start,
      session.duration_min,
      session.status,
      session.summary_for_family,
    ]);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(session);
    }
  }
  return unique;
}

function dedupeFaqs(faqs: Faq[]): Faq[] {
  const byQuestion = new Map<string, Faq>();
  for (const faq of faqs) {
    const key = normalizeSearchText(faq.question);
    const existing = byQuestion.get(key);
    if (!existing || faq.updated_at > existing.updated_at) {
      byQuestion.set(key, faq);
    }
  }
  return [...byQuestion.values()].sort((a, b) =>
    a.faq_id.localeCompare(b.faq_id),
  );
}

export function loadState(): State {
  const dataDir = getDataDir();
  const rawMeta = readJson<{ now: string; timezone: string }>(
    dataDir,
    "meta.json",
  );
  const parsedNow = parseStrictDateTime(rawMeta.now);
  if (!parsedNow.ok) {
    throw new Error(`meta.json has an invalid now value: ${rawMeta.now}`);
  }

  const students = readJson<Student[]>(dataDir, "students.json").map(
    normalizeStudent,
  );
  const parents = readJson<Parent[]>(dataDir, "parents.json").map(
    normalizeParent,
  );
  const coaches = readJson<Coach[]>(dataDir, "coaches.json").map(
    normalizeCoach,
  );
  const roadmaps = readJson<Roadmap[]>(dataDir, "roadmaps.json").map(
    normalizeRoadmap,
  );
  const sessions = dedupeSessions(
    readJson<Session[]>(dataDir, "sessions.json").map(normalizeSession),
  );
  const progressLogs = readJson<ProgressLog[]>(
    dataDir,
    "progress_logs.json",
  ).map(normalizeProgressLog);
  const faqs = dedupeFaqs(
    readJson<Faq[]>(dataDir, "faqs.json").map(normalizeFaq),
  );

  return {
    now: parsedNow.date,
    nowRaw: rawMeta.now,
    timezone: rawMeta.timezone,
    students,
    parents,
    coaches,
    roadmaps,
    sessions,
    progressLogs,
    faqs,
    tasks: [],
    feedback: [],
    reschedules: [],
    nextTaskSeq: 1,
    nextFeedbackSeq: 1,
  };
}

let state = loadState();

export function getState(): State {
  return state;
}

export function resetState(): void {
  state = loadState();
}
