import {
  createSeed,
  type AppState,
  type Area,
  type GoalStatus,
  type IdeaStatus,
  type ProjectStatus,
  type TaskTiming,
  type TaskPlanning,
} from "./data";
import { localDateKey, todayIsFull, uid } from "./helpers";
import { withCareerTaskLinks, type CareerObjective, type Certification } from "./career";
import { withLinkedProgress } from "./progress";
import { isScheduledTime } from "./schedule";
import { nextTaskOccurrence, updateTaskAutomation } from "./task-automation";
import { isDateKey, isEstimateMinutes } from "./task-timing";

export type Action =
  | { type: "toggle-task"; id: string }
  | { type: "save-career-objective"; objective: CareerObjective }
  | { type: "delete-career-objective"; id: string }
  | { type: "save-certification"; certification: Omit<Certification, "studyTaskId"> }
  | { type: "delete-certification"; id: string }
  | { type: "plan-certification-study"; id: string }
  | { type: "create-project"; name: string; description: string; area: Area }
  | { type: "edit-project"; id: string; name: string; description: string; area: Area }
  | { type: "capture-task"; title: string; area?: Area; id?: string; timing?: TaskTiming }
  | { type: "create-project-task"; projectId: string; title: string }
  | { type: "edit-task"; id: string; title: string; timing?: TaskTiming; planning?: TaskPlanning }
  | { type: "schedule-task"; id: string; scheduledFor: string | null; planning?: TaskPlanning }
  | { type: "set-daily-capacity"; minutes: number | null }
  | { type: "delete-task"; id: string }
  | { type: "set-project-status"; id: string; status: ProjectStatus }
  | { type: "create-idea"; title: string; description: string; area: Area }
  | { type: "edit-idea"; id: string; title: string; description: string; area: Area }
  | { type: "set-idea-status"; id: string; status: IdeaStatus }
  | { type: "promote-idea"; id: string }
  | {
      type: "create-goal";
      title: string;
      note: string;
      area: Area;
      nextStep: string;
      projectId: string | null;
    }
  | { type: "edit-goal"; id: string; title: string; note: string; area: Area; projectId: string | null }
  | { type: "bring-goal-to-today"; id: string; step?: string }
  | { type: "bring-task-to-today"; id: string }
  | { type: "set-goal-status"; id: string; status: GoalStatus }
  | { type: "delete-goal"; id: string }
  | { type: "delete-project"; id: string }
  | { type: "delete-idea"; id: string }
  | { type: "add-area"; name: string }
  | { type: "update-area"; area: Area; name: string; hidden: boolean }
  | { type: "delete-area"; name: string }
  | { type: "edit-today-task"; id: string; title: string; timing?: TaskTiming; planning?: TaskPlanning }
  | { type: "park-today-task"; id: string }
  | { type: "swap-today-task"; outId: string; inId: string }
  | { type: "swap-today-task"; outId: string; goalId: string; step?: string }
  | { type: "set-review"; key: keyof AppState["review"] }
  | { type: "reset-review" }
  | { type: "set-name"; name: string }
  | { type: "complete-onboarding"; name?: string }
  | { type: "set-day-key"; dayKey: string }
  | { type: "roll-day"; dayKey: string }
  | { type: "reset" };

function resolveArea(state: AppState, area: Area): Area {
  return state.areas.includes(area) ? area : state.areas[0];
}

function reassignArea(state: AppState, previous: Area, next: Area): AppState {
  if (previous === next) return state;
  const move = <T extends { area: Area }>(items: T[]): T[] =>
    items.map((item) => item.area === previous ? { ...item, area: next } : item);
  return {
    ...state,
    tasks: move(state.tasks),
    projects: move(state.projects),
    ideas: move(state.ideas),
    goals: move(state.goals),
  };
}

function validTiming(timing: TaskTiming | undefined) {
  return !timing || ((timing.dueDate === null || isDateKey(timing.dueDate))
    && (timing.estimateMinutes === null || isEstimateMinutes(timing.estimateMinutes)));
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some(({ id }) => id === item.id) ? items.map((entry) => entry.id === item.id ? item : entry) : [...items, item];
}

function reduce(
  state: AppState,
  action: Action,
  now: Date,
  createId: (prefix: string) => string,
): AppState {
  switch (action.type) {
    case "save-career-objective":
      return { ...state, career: { ...state.career, objectives: upsertById(state.career.objectives, action.objective) } };
    case "delete-career-objective":
      return { ...state, career: { ...state.career, objectives: state.career.objectives.filter(({ id }) => id !== action.id) } };
    case "save-certification": {
      const { certification } = action;
      const current = state.career.certifications.find(({ id }) => id === certification.id);
      const studyTaskId = current?.nextStudyAction === certification.nextStudyAction ? current.studyTaskId : null;
      return { ...state, career: { ...state.career, certifications: upsertById(state.career.certifications, { ...certification, studyTaskId }) } };
    }
    case "delete-certification":
      return { ...state, career: { ...state.career, certifications: state.career.certifications.filter(({ id }) => id !== action.id) } };
    case "plan-certification-study": {
      const certification = state.career.certifications.find(({ id }) => id === action.id);
      if (!certification?.nextStudyAction || certification.status === "earned"
        || state.tasks.some(({ id }) => id === certification.studyTaskId)) return state;
      const area = state.areas.find((item) => item.toLowerCase() === "career") ?? "Career";
      const studyTaskId = createId("t");
      const workspace = reduce(state, { type: "add-area", name: area }, now, createId);
      const planned = reduce(workspace, { type: "capture-task", id: studyTaskId, area, title: certification.nextStudyAction }, now, createId);
      if (planned === workspace) return state;
      return { ...planned, career: { ...planned.career, certifications: upsertById(planned.career.certifications, { ...certification, studyTaskId }) } };
    }
    case "toggle-task": {
      const full = todayIsFull(state.tasks);
      const current = state.tasks.find((task) => task.id === action.id);
      if (!current) return state;
      const next = !current.done && current.automation?.repeat && !current.automation.nextId
        ? nextTaskOccurrence(current, now, createId("t"), state.tasks.reduce((max, task) => Math.max(max, task.order), 0) + 1)
        : null;
      const created = next && !state.tasks.some((task) => task.id === next.id) ? next : null;
      const tasks = state.tasks.map((task) => task.id === current.id ? {
        ...task,
        done: !task.done,
        completedAt: task.done ? null : now.toISOString(),
        today: task.today && !(task.done && full),
        ...(created && task.automation ? { automation: { ...task.automation, nextId: created.id } } : {}),
      } : task);
      return {
        ...state,
        tasks: created ? [created, ...tasks] : tasks,
      };
    }
    case "capture-task":
    case "create-project-task": {
      const project = action.type === "create-project-task"
        ? state.projects.find((item) => item.id === action.projectId)
        : undefined;
      const title = action.title.trim();
      const timing = action.type === "capture-task" ? action.timing : undefined;
      if (!title || !validTiming(timing) || (action.type === "create-project-task" && !project)) return state;
      const id = (action.type === "capture-task" ? action.id : undefined) ?? createId("t");
      if (state.tasks.some((task) => task.id === id)) return state;
      const nextOrder = state.tasks.reduce((max, task) => Math.max(max, task.order), 0) + 1;
      return {
        ...state,
        tasks: [
          {
            id,
            title,
            area: project?.area ?? resolveArea(state, action.type === "capture-task" ? action.area ?? "Life" : "Life"),
            projectId: project?.id ?? null,
            goalId: null,
            done: false,
            today: false,
            order: nextOrder,
            ...timing,
          },
          ...state.tasks,
        ],
      };
    }
    case "edit-task":
    case "edit-today-task": {
      const title = action.title.trim();
      if (!title || !validTiming(action.timing)) return state;
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? updateTaskAutomation(task, { ...task, title, ...action.timing }, action.planning) : task,
        ),
      };
    }
    case "schedule-task": {
      const { id, scheduledFor } = action;
      if (scheduledFor !== null && !isScheduledTime(scheduledFor)) return state;
      const task = state.tasks.find((item) => item.id === id);
      if (!task || ((task.scheduledFor ?? null) === scheduledFor && !action.planning)) return state;
      return {
        ...state,
        tasks: state.tasks.map((item) => item.id === id
          ? updateTaskAutomation(item, { ...item, scheduledFor }, action.planning) : item),
      };
    }
    case "set-daily-capacity": {
      const { minutes } = action;
      if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440)) return state;
      const capacity = minutes === null ? null : { day: localDateKey(now), minutes };
      return { ...state, user: { ...state.user, capacity } };
    }
    case "delete-task":
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
      };
    case "create-project": {
      const name = action.name.trim();
      if (!name) return state;
      return {
        ...state,
        projects: [
          {
            id: createId("p"),
            name,
            description: action.description.trim() || "A deliberate commitment to what matters.",
            area: resolveArea(state, action.area),
            status: "active",
            progress: 0,
          },
          ...state.projects,
        ],
      };
    }
    case "edit-project": {
      const name = action.name.trim();
      if (!name) return state;
      const area = resolveArea(state, action.area);
      return {
        ...state,
        projects: state.projects.map((project) =>
          project.id === action.id
            ? {
                ...project,
                name,
                description: action.description.trim() || project.description,
                area,
              }
            : project,
        ),
        tasks: state.tasks.map((task) =>
          task.projectId === action.id ? { ...task, area } : task,
        ),
        goals: state.goals.map((goal) =>
          goal.projectId === action.id ? { ...goal, area } : goal,
        ),
      };
    }
    case "set-project-status":
      return {
        ...state,
        projects: state.projects.map((project) =>
          project.id === action.id ? { ...project, status: action.status } : project,
        ),
      };
    case "create-idea": {
      const title = action.title.trim();
      if (!title) return state;
      return {
        ...state,
        ideas: [
          {
            id: createId("i"),
            title,
            description: action.description.trim() || "Good ideas do not have to become commitments.",
            area: resolveArea(state, action.area),
            status: "quarantined",
            capturedAt: now.toISOString(),
          },
          ...state.ideas,
        ],
      };
    }
    case "edit-idea": {
      const title = action.title.trim();
      if (!title) return state;
      return {
        ...state,
        ideas: state.ideas.map((idea) =>
          idea.id === action.id
            ? {
                ...idea,
                title,
                description: action.description.trim() || idea.description,
                area: resolveArea(state, action.area),
              }
            : idea,
        ),
      };
    }
    case "set-idea-status":
      return {
        ...state,
        ideas: state.ideas.map((idea) =>
          idea.id === action.id ? { ...idea, status: action.status } : idea,
        ),
      };
    case "promote-idea": {
      const idea = state.ideas.find((item) => item.id === action.id);
      if (!idea) return state;
      return {
        ...state,
        projects: [
          {
            id: createId("p"),
            name: idea.title,
            description: idea.description,
            area: idea.area === "Life" && state.areas.includes("Product") ? "Product" : idea.area,
            status: "active",
            progress: 0,
          },
          ...state.projects,
        ],
        ideas: state.ideas.map((item) =>
          item.id === idea.id ? { ...item, status: "archived" } : item,
        ),
      };
    }
    case "create-goal": {
      const title = action.title.trim();
      if (!title) return state;
      const goalId = createId("g");
      const nextOrder = state.tasks.reduce((max, task) => Math.max(max, task.order), 0) + 1;
      const step = action.nextStep.trim();
      const projectId = state.projects.some((item) => item.id === action.projectId)
        ? action.projectId
        : null;
      return {
        ...state,
        goals: [
          {
            id: goalId,
            title,
            note: action.note.trim() || "A deliberate commitment to what matters.",
            area: resolveArea(state, action.area),
            progress: 0,
            projectId,
            status: "active",
          },
          ...state.goals,
        ],
        tasks: step
          ? [
              {
                id: createId("t"),
                title: step,
                area: resolveArea(state, action.area),
                projectId,
                goalId,
                done: false,
                today: false,
                order: nextOrder,
              },
              ...state.tasks,
            ]
          : state.tasks,
      };
    }
    case "edit-goal": {
      const title = action.title.trim();
      if (!title) return state;
      const projectId = state.projects.some((item) => item.id === action.projectId)
        ? action.projectId
        : null;
      const area = resolveArea(state, action.area);
      return {
        ...state,
        goals: state.goals.map((goal) =>
          goal.id === action.id
            ? {
                ...goal,
                title,
                note: action.note.trim() || goal.note,
                area,
                projectId,
              }
            : goal,
        ),
        tasks: state.tasks.map((task) =>
          task.goalId === action.id ? { ...task, area, projectId } : task,
        ),
      };
    }
    case "set-goal-status": {
      const goal = state.goals.find((item) => item.id === action.id);
      if (!goal || goal.status !== "active") return state;
      if (action.status === "active") return state;
      return {
        ...state,
        goals: state.goals.map((item) =>
          item.id === action.id
            ? { ...item, status: action.status }
            : item,
        ),
        tasks: state.tasks.map((task) =>
          task.goalId === action.id && task.today && !task.done
            ? { ...task, today: false }
            : task,
        ),
      };
    }
    case "delete-goal":
      return {
        ...state,
        goals: state.goals.filter((goal) => goal.id !== action.id),
        tasks: state.tasks
          .filter((task) => !(task.goalId === action.id && !task.projectId))
          .map((task) =>
            task.goalId === action.id ? { ...task, goalId: null } : task,
          ),
      };
    case "delete-project":
      return {
        ...state,
        projects: state.projects.filter((project) => project.id !== action.id),
        goals: state.goals.map((goal) =>
          goal.projectId === action.id ? { ...goal, projectId: null } : goal,
        ),
        tasks: state.tasks
          .filter((task) => !(task.projectId === action.id && !task.goalId))
          .map((task) =>
            task.projectId === action.id ? { ...task, projectId: null } : task,
          ),
      };
    case "delete-idea":
      return {
        ...state,
        ideas: state.ideas.filter((idea) => idea.id !== action.id),
      };
    case "add-area": {
      const name = action.name.trim();
      if (!name) return state;
      const exists = state.areas.some((area) => area.toLowerCase() === name.toLowerCase());
      if (exists) return state;
      return { ...state, areas: [...state.areas, name] };
    }
    case "update-area": {
      const { area, hidden } = action;
      const name = action.name.trim();
      if (!name || !state.areas.includes(area)) return state;
      const exists = state.areas.some((item) => item !== area && item.toLowerCase() === name.toLowerCase());
      if (exists) return state;
      const areas = state.areas.map((item) => item === area ? name : item);
      const hiddenAreas = new Set(state.hiddenAreas);
      hiddenAreas.delete(area);
      if (hidden) hiddenAreas.add(name);
      return {
        ...reassignArea(state, area, name),
        areas,
        hiddenAreas: areas.filter((item) => hiddenAreas.has(item)),
      };
    }
    case "delete-area": {
      const areas = state.areas.filter((area) => area !== action.name);
      if (areas.length === 0 || areas.length === state.areas.length) return state;
      return {
        ...reassignArea(state, action.name, areas[0]),
        areas,
        hiddenAreas: state.hiddenAreas.filter((area) => area !== action.name),
      };
    }
    case "bring-goal-to-today": {
      const goal = state.goals.find((item) => item.id === action.id);
      if (!goal || goal.status !== "active") return state;
      if (todayIsFull(state.tasks)) return state;
      const existing = state.tasks.find(
        (task) => task.goalId === goal.id && !task.done && !task.today,
      );
      if (existing) {
        return {
          ...state,
          tasks: state.tasks.map((task) =>
            task.id === existing.id ? { ...task, today: true } : task,
          ),
        };
      }
      const alreadyToday = state.tasks.some(
        (task) => task.goalId === goal.id && task.today && !task.done,
      );
      if (alreadyToday) return state;
      const step = action.step?.trim();
      if (!step) return state;
      const nextOrder = state.tasks.reduce((max, task) => Math.max(max, task.order), 0) + 1;
      return {
        ...state,
        tasks: [
          {
            id: createId("t"),
            title: step,
            area: goal.area,
            projectId: goal.projectId,
            goalId: goal.id,
            done: false,
            today: true,
            order: nextOrder,
          },
          ...state.tasks,
        ],
      };
    }
    case "bring-task-to-today": {
      const target = state.tasks.find((task) => task.id === action.id);
      if (!target || target.done || target.today) return state;
      if (todayIsFull(state.tasks)) return state;
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, today: true } : task,
        ),
      };
    }
    case "park-today-task":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id && !task.done ? { ...task, today: false } : task,
        ),
      };
    case "swap-today-task": {
      const outgoing = state.tasks.find((task) => task.id === action.outId);
      if (!outgoing?.today || outgoing.done) return state;

      const afterParking = {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.outId ? { ...task, today: false } : task,
        ),
      };
      if ("inId" in action) {
        if (action.inId === outgoing.id) return state;
        const next = reduce(afterParking, { type: "bring-task-to-today", id: action.inId }, now, createId);
        return next === afterParking ? state : next;
      }

      if (outgoing.goalId === action.goalId) return state;
      const next = reduce(afterParking, {
        type: "bring-goal-to-today",
        id: action.goalId,
        step: action.step,
      }, now, createId);
      return next === afterParking ? state : next;
    }
    case "set-review":
      return { ...state, review: { ...state.review, [action.key]: !state.review[action.key] } };
    case "reset-review":
      return { ...state, review: { clearedInbox: false, choseTomorrow: false, archivedOne: false } };
    case "set-name":
      return { ...state, user: { ...state.user, name: action.name } };
    case "complete-onboarding": {
      const name = action.name?.trim() || state.user.name.trim();
      return { ...state, user: { ...state.user, name, onboarded: true } };
    }
    case "set-day-key":
      if (state.user.dayKey === action.dayKey) return state;
      return { ...state, user: { ...state.user, dayKey: action.dayKey } };
    case "roll-day": {
      if (state.user.dayKey === action.dayKey) return state;
      return {
        ...state,
        user: { ...state.user, dayKey: action.dayKey },
        tasks: state.tasks.map((task) => (task.today ? { ...task, today: false } : task)),
      };
    }
    case "reset": {
      const next = createSeed(state.user.name, now);
      return { ...next, user: { ...next.user, onboarded: true } };
    }
    default:
      return state;
  }
}

export function plannerReducer(
  state: AppState,
  action: Action,
  now = new Date(),
  createId = uid,
): AppState {
  const next = reduce(state, action, now, createId);
  if (next === state) return state;
  const career = next.tasks === state.tasks ? next.career : withCareerTaskLinks(next.career, next.tasks);
  return withLinkedProgress(career === next.career ? next : { ...next, career });
}

export function advanceDay(state: AppState, now: Date): AppState {
  const dayKey = localDateKey(now);
  const type = state.user.dayKey ? "roll-day" : "set-day-key";
  return plannerReducer(state, { type, dayKey }, now);
}
