import { isDateKey } from "./task-timing";
import type { Task } from "./data";

export const certificationStatuses = [
  { value: "planned", title: "Planned" },
  { value: "studying", title: "Studying" },
  { value: "scheduled", title: "Exam scheduled" },
  { value: "earned", title: "Earned" },
] as const;

export type CertificationStatus = (typeof certificationStatuses)[number]["value"];
export type CareerObjective = { id: string; title: string; targetRole: string; salaryCents: number | null };
export type Certification = {
  id: string;
  name: string;
  status: CertificationStatus;
  examDate: string | null;
  nextStudyAction: string;
  studyTaskId: string | null;
};
export const applicationStages = [
  { value: "saved", title: "Saved" }, { value: "applied", title: "Applied" },
  { value: "interviewing", title: "Interviewing" }, { value: "offer", title: "Offer" },
  { value: "accepted", title: "Accepted" }, { value: "rejected", title: "Rejected" },
  { value: "withdrawn", title: "Withdrawn" },
] as const;

export type ApplicationStage = (typeof applicationStages)[number]["value"];
export type JobEvent = { kind: "interview" | "follow-up"; taskId: string };
export type JobApplication = { id: string; company: string; role: string; url: string; stage: ApplicationStage; events: JobEvent[] };

export function nextCareerEvent(applications: readonly JobApplication[], tasks: ReadonlyMap<string, Task>, now: Date) {
  const events = applications.flatMap((application) => {
    if (["accepted", "rejected", "withdrawn"].includes(application.stage)) return [];
    return application.events.flatMap(({ taskId, kind }) => {
      const task = tasks.get(taskId);
      return task?.scheduledFor && !task.done
        ? [{ application, kind, scheduledFor: task.scheduledFor, area: task.area }] : [];
    });
  }).sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  const upcoming = events.find(({ scheduledFor }) => new Date(scheduledFor) >= now);
  if (upcoming) return { ...upcoming, overdue: false };
  const followUp = events.find(({ kind }) => kind === "follow-up");
  return followUp ? { ...followUp, overdue: true } : null;
}
export const studyKinds = [{ value: "skill", title: "Skill" }, { value: "course", title: "Course" }, { value: "lab", title: "Lab" }] as const;
const learningKinds = [...studyKinds, { value: "reading", title: "Reading" }, { value: "language", title: "Language" }] as const;

export const languagePracticeKinds = [
  { value: "listening", title: "Listening" }, { value: "speaking", title: "Speaking" },
  { value: "reading", title: "Reading" }, { value: "writing", title: "Writing" },
] as const;

export type LanguagePractice = (typeof languagePracticeKinds)[number]["value"];
export const studyStatuses = [
  { value: "planned", title: "Planned" }, { value: "in-progress", title: "In progress" }, { value: "completed", title: "Completed" },
] as const;
export type StudySession = { id: string; date: string; minutes: number; notes: string; practice?: LanguagePractice };
export type ReadingDetails = { list: string; author: string; pagesRead: number; totalPages: number | null };
export type StudyPlan = {
  id: string;
  title: string;
  kind: (typeof learningKinds)[number]["value"];
  status: (typeof studyStatuses)[number]["value"];
  goal: string;
  targetMinutes: number | null;
  nextStudyAction: string;
  studyTaskId: string | null;
  sessions: StudySession[];
  reading?: ReadingDetails;
  language?: string;
};
export type Career = { objectives: CareerObjective[]; certifications: Certification[]; jobApplications: JobApplication[]; studyPlans: StudyPlan[] };

export function emptyCareer(): Career {
  return { objectives: [], certifications: [], jobApplications: [], studyPlans: [] };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Career record.");
  return value as Record<string, unknown>;
}

function field(value: unknown, label: string, required = false): string {
  if (typeof value !== "string" || value.length > 160 || (required && !value.trim())) {
    throw new Error(label + " is missing or invalid.");
  }
  return value.trim();
}

function rows<T>(value: unknown, read: (row: Record<string, unknown>, id: string) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid Career list.");
  const ids = new Set<string>();
  return value.map((entry) => {
    const row = record(entry);
    const id = field(row.id, "Career ID", true);
    if (ids.has(id)) throw new Error("Duplicate Career ID.");
    ids.add(id);
    return read(row, id);
  });
}

export function readCareer(value: unknown): Career {
  if (value === undefined) return emptyCareer();
  const career = record(value);
  return {
    objectives: rows(career.objectives, (row, id) => {
      const { salaryCents } = row;
      if (salaryCents !== null && (typeof salaryCents !== "number" || !Number.isSafeInteger(salaryCents) || salaryCents < 1)) {
        throw new Error("Enter a positive salary goal in USD.");
      }
      return { id, title: field(row.title, "Objective", true), targetRole: field(row.targetRole, "Target role"), salaryCents };
    }),
    certifications: rows(career.certifications, (row, id) => {
      const status = certificationStatuses.find(({ value }) => value === row.status)?.value;
      if (!status) throw new Error("Invalid certification status.");
      const { examDate } = row;
      if (examDate !== null && !isDateKey(examDate)) throw new Error("Enter an exam date in YYYY-MM-DD format.");
      if (examDate === null && status === "scheduled") throw new Error("Enter an exam date for a scheduled certification.");
      return {
        id, name: field(row.name, "Certification name", true), status, examDate,
        nextStudyAction: field(row.nextStudyAction, "Next study action"),
        studyTaskId: row.studyTaskId == null ? null : field(row.studyTaskId, "Study task ID", true),
      };
    }),
    jobApplications: rows(career.jobApplications ?? [], readJobApplication),
    studyPlans: rows(career.studyPlans ?? [], readStudyPlan),
  };
}

export function readStudySession(row: Record<string, unknown>, id: string): StudySession {
  const { date, minutes } = row;
  if (!isDateKey(date)) throw new Error("Enter a session date in YYYY-MM-DD format.");
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error("Enter a session length from 1 to 1,440 minutes.");
  }
  const practice = languagePracticeKinds.find(({ value }) => value === row.practice)?.value;
  if (row.practice != null && !practice) throw new Error("Choose a practice type.");
  return { id, date, minutes, notes: field(row.notes, "Session notes"), ...(practice ? { practice } : {}) };
}

export function readStudyPlan(row: Record<string, unknown>, id: string): StudyPlan {
  const kind = learningKinds.find(({ value }) => value === row.kind)?.value;
  const status = studyStatuses.find(({ value }) => value === row.status)?.value;
  if (!kind || !status) throw new Error("Choose a study plan type and status.");
  const { targetMinutes } = row;
  if (targetMinutes !== null && (typeof targetMinutes !== "number" || !Number.isSafeInteger(targetMinutes) || targetMinutes < 1)) {
    throw new Error("Enter a positive whole number for your study target.");
  }
  const goal = field(row.goal, "Learning goal");
  const language = kind === "language" ? field(row.language, "Language", true) : undefined;
  return {
    id, title: field(row.title, kind === "reading" ? "Title" : kind === "language" ? "Language goal" : "Study plan name", true), kind, status,
    goal, targetMinutes,
    ...(kind === "reading" ? { reading: readReadingDetails(row.reading) } : {}),
    ...(language ? { language } : {}),
    nextStudyAction: field(row.nextStudyAction, "Next study action"),
    studyTaskId: row.studyTaskId == null ? null : field(row.studyTaskId, "Study task ID", true),
    sessions: rows(row.sessions, readStudySession),
  };
}

function readReadingDetails(value: unknown): ReadingDetails {
  const row = record(value);
  const { pagesRead, totalPages } = row;
  if (typeof pagesRead !== "number" || !Number.isSafeInteger(pagesRead) || pagesRead < 0) {
    throw new Error("Enter a whole number of pages read, starting at zero.");
  }
  if (totalPages !== null && (typeof totalPages !== "number" || !Number.isSafeInteger(totalPages) || totalPages < 1)) {
    throw new Error("Enter a positive whole number for the total pages.");
  }
  if (totalPages !== null && pagesRead > totalPages) {
    throw new Error("Pages read can’t exceed the total pages.");
  }
  return { list: field(row.list, "Reading list name", true), author: field(row.author, "Author"), pagesRead, totalPages };
}

export function readJobApplication(row: Record<string, unknown>, id: string): JobApplication {
  const company = field(row.company, "Company", true);
  const role = field(row.role, "Role", true);
  const stage = applicationStages.find(({ value }) => value === row.stage)?.value;
  if (!stage) throw new Error("Choose an application stage.");
  if (typeof row.url !== "string" || row.url.length > 2048) throw new Error("Invalid application link.");
  const url = row.url.trim();
  if (url) {
    try {
      const parsed = new URL(url);
      if (!/^https?:\/\//i.test(url) || !parsed.hostname || parsed.username || parsed.password) throw new Error();
    } catch {
      throw new Error("Enter a full link starting with https:// or http://.");
    }
  }
  if (!Array.isArray(row.events)) throw new Error("Invalid application events.");
  const seen = new Set<string>();
  const events = row.events.map((value): JobEvent => {
    const event = record(value);
    const taskId = field(event.taskId, "Calendar task ID", true);
    if (seen.has(taskId) || (event.kind !== "interview" && event.kind !== "follow-up")) {
      throw new Error("Invalid application event.");
    }
    seen.add(taskId);
    return { taskId, kind: event.kind };
  });
  return { id, company, role, url, stage, events };
}

export function jobEventTitle(application: Pick<JobApplication, "company" | "role">, kind: JobEvent["kind"]) {
  return (kind === "interview" ? "Interview" : "Follow-up") + ` · ${application.company} · ${application.role}`;
}

export function withCareerTaskLinks(career: Career, tasks: readonly { id: string }[]): Career {
  if (!career.certifications.some(({ studyTaskId }) => studyTaskId) && !career.jobApplications.some(({ events }) => events.length)
    && !career.studyPlans.some(({ studyTaskId }) => studyTaskId)) return career;
  const ids = new Set(tasks.map(({ id }) => id));
  const keepTaskLink = <T extends { studyTaskId: string | null }>(item: T): T =>
    item.studyTaskId && !ids.has(item.studyTaskId) ? { ...item, studyTaskId: null } : item;
  const certifications = career.certifications.map(keepTaskLink);
  const studyPlans = career.studyPlans.map(keepTaskLink);
  const jobApplications = career.jobApplications.map((application) => {
    const events = application.events.filter(({ taskId }) => ids.has(taskId));
    return events.length === application.events.length ? application : { ...application, events };
  });
  const changed = certifications.some((item, index) => item !== career.certifications[index])
    || jobApplications.some((item, index) => item !== career.jobApplications[index])
    || studyPlans.some((item, index) => item !== career.studyPlans[index]);
  return changed ? { ...career, certifications, jobApplications, studyPlans } : career;
}
