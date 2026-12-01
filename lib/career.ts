import { isDateKey } from "./task-timing";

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
export type Career = { objectives: CareerObjective[]; certifications: Certification[] };

export function emptyCareer(): Career {
  return { objectives: [], certifications: [] };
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
  };
}

export function withCareerTaskLinks(career: Career, tasks: readonly { id: string }[]): Career {
  if (!career.certifications.some(({ studyTaskId }) => studyTaskId)) return career;
  const ids = new Set(tasks.map(({ id }) => id));
  const certifications = career.certifications.map((certification) =>
    certification.studyTaskId && !ids.has(certification.studyTaskId) ? { ...certification, studyTaskId: null } : certification);
  return certifications.some((item, index) => item !== career.certifications[index]) ? { ...career, certifications } : career;
}
