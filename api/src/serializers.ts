import type {
  Faq,
  FeedbackRecord,
  ProgressLog,
  Roadmap,
  Session,
  Student,
  TaskRecord,
} from "./types.ts";

export function serializeStudent(student: Student) {
  return {
    student_id: student.student_id,
    name: student.name,
    grade: student.grade,
    coach_id: student.coach_id,
    status: student.status,
  };
}

export function serializeSession(session: Session) {
  return {
    session_id: session.session_id,
    student_id: session.student_id,
    type: session.type,
    mentor_name: session.mentor_name,
    start: session.start,
    duration_min: session.duration_min,
    status: session.status,
    summary: session.summary_for_family,
  };
}

export function serializeRoadmap(roadmap: Roadmap) {
  return {
    student_id: roadmap.student_id,
    updated_at: roadmap.updated_at,
    goals: roadmap.goals.map((goal) => ({
      goal_id: goal.goal_id,
      title: goal.title,
      milestones: goal.milestones.map((milestone) => ({
        milestone_id: milestone.milestone_id,
        title: milestone.title,
        status: milestone.status,
        due_date: milestone.due_date,
      })),
    })),
  };
}

export function serializeProgressLog(log: ProgressLog) {
  return {
    log_id: log.log_id,
    student_id: log.student_id,
    date: log.date,
    text: log.text,
  };
}

export function serializeFaq(faq: Faq) {
  return {
    faq_id: faq.faq_id,
    question: faq.question,
    answer: faq.answer,
    updated_at: faq.updated_at,
  };
}

export function serializeTask(task: TaskRecord) {
  return {
    task_id: task.task_id,
    student_id: task.student_id,
    coach_id: task.coach_id,
    reason: task.reason,
  };
}

export function serializeFeedback(feedback: FeedbackRecord) {
  return {
    feedback_id: feedback.feedback_id,
    student_id: feedback.student_id,
  };
}
