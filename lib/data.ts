import { localDateKey } from "./helpers";
import { emptyCareer, type Career } from "./career";
import { emptyPortfolio, type Portfolio } from "./portfolio";
import type { Milestone } from "./milestones";
import { emptyFitness, type Fitness } from "./fitness";
import { emptyNutrition, type Nutrition } from "./nutrition";
import { emptyFaith, type Faith } from "./faith";
import { emptyPersonal, type Personal } from "./personal";
import { emptyReviewHistory, type ReviewHistory } from "./review-history";
import { defaultReviewReminders, type ReviewReminderSettings } from "./review-reminders";

export const DEFAULT_AREAS = ["Career", "Product", "Fitness", "Ministry", "Life"] as const;
export type Area = string;
export type ProjectStatus = "active" | "paused" | "maintain" | "archived";
export type IdeaStatus = "quarantined" | "reviewing" | "archived";
export type GoalStatus = "active" | "reached" | "released";

export type TaskTiming = {
  dueDate: string | null;
  estimateMinutes: number | null;
};

export type RepeatFrequency = "daily" | "weekly" | "monthly";

export type TaskPlanning = {
  repeat: RepeatFrequency | null;
  scheduleReminder: number | null;
  deadlineReminder: number | null;
};

export type TaskAutomation = TaskPlanning & {
  scheduleDay: number | null;
  deadlineDay: number | null;
  nextId: string | null;
};

export type DailyCapacity = { day: string; minutes: number };

export type Task = {
  id: string;
  title: string;
  area: Area;
  projectId: string | null;
  goalId: string | null;
  done: boolean;
  completedAt?: string | null;
  timeSpentMinutes?: number;
  today: boolean;
  order: number;
  scheduledFor?: string | null; // Local calendar date and time, YYYY-MM-DDTHH:mm.
  automation?: TaskAutomation | null;
} & Partial<TaskTiming>;

export type Project = {
  id: string;
  name: string;
  description: string;
  area: Area;
  status: ProjectStatus;
  progress: number;
};

export type Idea = {
  id: string;
  title: string;
  description: string;
  area: Area;
  status: IdeaStatus;
  capturedAt: string;
};

export type Goal = {
  id: string;
  title: string;
  note: string;
  area: Area;
  progress: number;
  projectId: string | null;
  status: GoalStatus;
};

export type AppState = {
  user: { name: string; quarantineDays: number; onboarded: boolean; dayKey: string; capacity?: DailyCapacity | null };
  tasks: Task[];
  projects: Project[];
  ideas: Idea[];
  goals: Goal[];
  career: Career;
  portfolio: Portfolio;
  milestones: Milestone[];
  fitness: Fitness;
  nutrition: Nutrition;
  faith: Faith;
  personal: Personal;
  reviewHistory: ReviewHistory;
  reviewReminders: ReviewReminderSettings;
  areas: string[];
  hiddenAreas: string[];
  review: {
    clearedInbox: boolean;
    choseTomorrow: boolean;
    archivedOne: boolean;
  };
};

export function createSeed(name = "", now = new Date()): AppState {
  return {
    user: { name, quarantineDays: 14, onboarded: false, dayKey: localDateKey(now) },
    areas: [...DEFAULT_AREAS],
    hiddenAreas: [],
    tasks: [],
    projects: [],
    ideas: [],
    goals: [],
    career: emptyCareer(),
    portfolio: emptyPortfolio(),
    milestones: [],
    fitness: emptyFitness(),
    nutrition: emptyNutrition(),
    faith: emptyFaith(),
    personal: emptyPersonal(),
    reviewHistory: emptyReviewHistory(),
    reviewReminders: defaultReviewReminders(),
    review: {
      clearedInbox: false,
      choseTomorrow: false,
      archivedOne: false,
    },
  };
}
