export type Role = "teen" | "parent" | "coach";

export type ErrorCode =
  | "forbidden"
  | "not_found"
  | "invalid_request"
  | "needs_clarification";

export interface Identity {
  callerId: string;
  role: Role;
  studentIds: ReadonlySet<string>;
}

export interface Student {
  student_id: string;
  name: string;
  grade: number;
  coach_id: string;
  status: string;
}

export interface Parent {
  parent_id: string;
  student_ids: string[];
}

export interface Coach {
  coach_id: string;
  student_ids: string[];
}

export interface Milestone {
  milestone_id: string;
  title: string;
  status: string;
  due_date: string;
}

export interface Goal {
  goal_id: string;
  title: string;
  milestones: Milestone[];
}

export interface Roadmap {
  student_id: string;
  updated_at: string;
  goals: Goal[];
}

export interface Session {
  session_id: string;
  student_id: string;
  mentor_id: string;
  mentor_name: string;
  type: string;
  start: string;
  duration_min: number;
  status: string;
  summary_for_family: string | null;
}

export interface ProgressLog {
  log_id: string;
  student_id: string;
  date: string;
  text: string;
}

export interface Faq {
  faq_id: string;
  question: string;
  answer: string;
  audience: string;
  updated_at: string;
}

export interface TaskRecord {
  task_id: string;
  student_id: string;
  coach_id: string;
  reason: string;
  summary: string;
}

export interface FeedbackRecord {
  feedback_id: string;
  student_id: string;
  text: string;
}

export interface RescheduleRecord {
  student_id: string;
  month: string;
}

export interface State {
  now: Date;
  nowRaw: string;
  timezone: string;

  students: Student[];
  parents: Parent[];
  coaches: Coach[];
  roadmaps: Roadmap[];
  sessions: Session[];
  progressLogs: ProgressLog[];
  faqs: Faq[];

  tasks: TaskRecord[];
  feedback: FeedbackRecord[];
  reschedules: RescheduleRecord[];

  nextTaskSeq: number;
  nextFeedbackSeq: number;
}
