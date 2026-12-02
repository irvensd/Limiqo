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
import { jobEventTitle, withCareerTaskLinks, type CareerObjective, type Certification, type JobApplication, type JobEvent, type StudyPlan, type StudySession } from "./career";
import { portfolioCapacityIssue, withPortfolioLinks, type PortfolioEntry, type PortfolioLimits } from "./portfolio";
import { withMilestoneLinks, type Milestone } from "./milestones";
import { withFitnessLinks, type Routine, type Workout, type WeighIn } from "./fitness";
import { groceryList, reconcileGroceryChecks, type Meal, type Nutrients } from "./nutrition";
import { faithCommitmentKinds, withFaithTaskLinks, type FaithCommitment, type FaithStudy, type Prayer, type ReadingPlan } from "./faith";
import { personalNeedsDate, withPersonalTaskLinks, type PersonalItem, type PersonalNote } from "./personal";
import { recordUnfinishedPriorities, saveReview, type ReviewKind } from "./review-history";
import { readReviewReminders, type ReviewReminderSettings } from "./review-reminders";
import { withLinkedProgress } from "./progress";
import { isScheduledTime, weekDates } from "./schedule";
import { nextTaskOccurrence, updateTaskAutomation } from "./task-automation";
import { isDateKey, isEstimateMinutes } from "./task-timing";

export type Action =
  | { type: "toggle-task"; id: string }
  | { type: "set-task-time"; id: string; minutes: number | null }
  | { type: "save-personal-item"; item: PersonalItem; title: string; timing: TaskTiming; planning: TaskPlanning }
  | { type: "save-personal-note"; note: PersonalNote }
  | { type: "delete-personal-note"; id: string }
  | { type: "save-reading-plan"; plan: ReadingPlan }
  | { type: "delete-reading-plan"; id: string }
  | { type: "set-reading-progress"; id: string; passageId: string; done: boolean }
  | { type: "save-prayer"; prayer: Pick<Prayer, "id" | "title" | "notes"> }
  | { type: "delete-prayer"; id: string }
  | { type: "mark-prayed"; id: string }
  | { type: "set-prayer-answered"; id: string; answered: boolean }
  | { type: "save-faith-study"; study: FaithStudy }
  | { type: "delete-faith-study"; id: string }
  | { type: "create-faith-commitment"; commitment: FaithCommitment; title: string; timing: TaskTiming }
  | { type: "set-nutrition-targets"; targets: Nutrients }
  | { type: "save-meal"; meal: Meal }
  | { type: "delete-meal"; id: string }
  | { type: "set-grocery-check"; week: string; ingredient: string; checked: boolean }
  | { type: "save-routine"; routine: Routine }
  | { type: "delete-routine"; id: string }
  | { type: "schedule-routine"; id: string; taskId: string; scheduledFor: string; planning: TaskPlanning }
  | { type: "save-workout"; workout: Workout }
  | { type: "delete-workout"; id: string }
  | { type: "save-weigh-in"; weighIn: WeighIn }
  | { type: "delete-weigh-in"; id: string }
  | { type: "save-milestone"; milestone: Milestone }
  | { type: "delete-milestone"; id: string }
  | { type: "mark-milestone"; id: string; complete: boolean }
  | { type: "save-portfolio-entry"; entry: PortfolioEntry }
  | { type: "delete-portfolio-entry"; id: string }
  | { type: "set-portfolio-limits"; limits: PortfolioLimits }
  | { type: "save-career-objective"; objective: CareerObjective }
  | { type: "delete-career-objective"; id: string }
  | { type: "save-certification"; certification: Omit<Certification, "studyTaskId"> }
  | { type: "delete-certification"; id: string }
  | { type: "plan-certification-study"; id: string }
  | { type: "save-study-plan"; plan: Omit<StudyPlan, "sessions" | "studyTaskId"> }
  | { type: "delete-study-plan"; id: string }
  | { type: "save-study-session"; id: string; session: StudySession }
  | { type: "delete-study-session"; id: string; sessionId: string }
  | { type: "create-study-task"; id: string }
  | { type: "save-job-application"; application: Omit<JobApplication, "events"> }
  | { type: "delete-job-application"; id: string }
  | { type: "schedule-job-event"; id: string; event: JobEvent; scheduledFor: string; planning: TaskPlanning }
  | { type: "create-project"; name: string; description: string; area: Area }
  | { type: "edit-project"; id: string; name: string; description: string; area: Area }
  | { type: "capture-task"; title: string; area?: Area; id?: string; timing?: TaskTiming }
  | { type: "create-project-task"; projectId: string; title: string }
  | { type: "edit-task"; id: string; title: string; timing?: TaskTiming; planning?: TaskPlanning }
  | { type: "schedule-task"; id: string; scheduledFor: string | null; planning?: TaskPlanning }
  | { type: "set-daily-capacity"; minutes: number | null }
  | { type: "delete-task"; id: string }
  | { type: "set-project-status"; id: string; status: ProjectStatus }
  | { type: "create-idea"; title: string; description: string; area: Area; createArea?: boolean }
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
  | { type: "set-review-reminders"; settings: ReviewReminderSettings }
  | { type: "save-review"; kind: ReviewKind; start: string; carryTaskIds: string[]; note: string }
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
    case "save-reading-plan": {
      const previous = state.faith.readingPlans.find(({ id }) => id === action.plan.id);
      const checked = new Map(previous?.passages.map(({ id, done }) => [id, done]));
      const passages = action.plan.passages.map((passage) => ({ ...passage, done: checked.get(passage.id) ?? passage.done }));
      const readingPlans = upsertById(state.faith.readingPlans, { ...action.plan, passages });
      return { ...state, faith: { ...state.faith, readingPlans } };
    }
    case "delete-reading-plan":
      return { ...state, faith: { ...state.faith, readingPlans: state.faith.readingPlans.filter(({ id }) => id !== action.id) } };
    case "set-reading-progress": {
      const plan = state.faith.readingPlans.find(({ id }) => id === action.id);
      if (!plan?.passages.some(({ id, done }) => id === action.passageId && done !== action.done)) return state;
      const passages = plan.passages.map((passage) => passage.id === action.passageId ? { ...passage, done: action.done } : passage);
      return { ...state, faith: { ...state.faith, readingPlans: upsertById(state.faith.readingPlans, { ...plan, passages }) } };
    }
    case "save-prayer": {
      const previous = state.faith.prayers.find(({ id }) => id === action.prayer.id);
      const prayer = { ...action.prayer, answered: previous?.answered ?? false, lastPrayedOn: previous?.lastPrayedOn ?? null };
      return { ...state, faith: { ...state.faith, prayers: upsertById(state.faith.prayers, prayer) } };
    }
    case "delete-prayer":
      return { ...state, faith: { ...state.faith, prayers: state.faith.prayers.filter(({ id }) => id !== action.id) } };
    case "mark-prayed":
    case "set-prayer-answered": {
      const prayer = state.faith.prayers.find(({ id }) => id === action.id);
      if (!prayer) return state;
      const next = action.type === "mark-prayed" ? { ...prayer, lastPrayedOn: localDateKey(now) } : { ...prayer, answered: action.answered };
      if (next.lastPrayedOn === prayer.lastPrayedOn && next.answered === prayer.answered) return state;
      return { ...state, faith: { ...state.faith, prayers: upsertById(state.faith.prayers, next) } };
    }
    case "save-faith-study":
      return { ...state, faith: { ...state.faith, studies: upsertById(state.faith.studies, action.study) } };
    case "delete-faith-study":
      return { ...state, faith: { ...state.faith, studies: state.faith.studies.filter(({ id }) => id !== action.id) } };
    case "save-personal-item": {
      const { item, title, timing, planning } = action;
      const id = item.taskId;
      const current = state.tasks.find((task) => task.id === id);
      const exists = state.personal.items.some((entry) => entry.taskId === id);
      if (!id || !title.trim() || !validTiming(timing) || Boolean(current) !== exists) return state;
      if (personalNeedsDate(item.kind) && !timing.dueDate && !current?.scheduledFor) return state;

      let next = state;
      if (!current) {
        const area = state.areas.find((name) => name.toLowerCase() === "personal") ?? "Personal";
        next = reduce(next, { type: "add-area", name: area }, now, createId);
        next = reduce(next, { type: "capture-task", id, title, area, timing }, now, createId);
      }
      const savedItem = { ...item, person: item.person.trim(), details: item.details.trim() };
      const items = exists
        ? next.personal.items.map((entry) => entry.taskId === id ? savedItem : entry)
        : [...next.personal.items, savedItem];
      return reduce({ ...next, personal: { ...next.personal, items } }, { type: "edit-task", id, title, timing, planning }, now, createId);
    }
    case "save-personal-note": {
      const title = action.note.title.trim();
      if (!action.note.id || !title) return state;
      const notes = upsertById(state.personal.notes, { ...action.note, title, body: action.note.body.trim() });
      return { ...state, personal: { ...state.personal, notes } };
    }
    case "delete-personal-note":
      return { ...state, personal: { ...state.personal, notes: state.personal.notes.filter(({ id }) => id !== action.id) } };
    case "create-faith-commitment": {
      const { commitment, timing } = action;
      const title = action.title.trim();
      const kind = faithCommitmentKinds.find(({ value }) => value === commitment.kind);
      if (!title || !kind || !validTiming(timing) || state.tasks.some(({ id }) => id === commitment.taskId)) return state;
      const area = state.areas.find((name) => name.toLowerCase() === "ministry") ?? "Ministry";
      const workspace = reduce(state, { type: "add-area", name: area }, now, createId);
      const captured = reduce(workspace, { type: "capture-task", id: commitment.taskId, area, title: kind.title + " · " + title, timing }, now, createId);
      return { ...captured, faith: { ...captured.faith, commitments: [...captured.faith.commitments, commitment] } };
    }
    case "set-nutrition-targets":
      return { ...state, nutrition: { ...state.nutrition, targets: action.targets } };
    case "save-meal":
    case "delete-meal": {
      const meals = action.type === "save-meal" ? upsertById(state.nutrition.meals, action.meal)
        : state.nutrition.meals.filter(({ id }) => id !== action.id);
      return { ...state, nutrition: reconcileGroceryChecks({ ...state.nutrition, meals }) };
    }
    case "set-grocery-check": {
      const { week, ingredient, checked } = action;
      if (!isDateKey(week) || weekDates(week)[0] !== week) return state;
      const matches = (item: { week: string; ingredient: string }) => item.week === week && item.ingredient === ingredient;
      if (state.nutrition.groceryChecks.some(matches) === checked) return state;
      if (checked && !groceryList(state.nutrition.meals, week).some(({ key }) => key === ingredient)) return state;
      const groceryChecks = checked ? [...state.nutrition.groceryChecks, { week, ingredient }]
        : state.nutrition.groceryChecks.filter((item) => !matches(item));
      return { ...state, nutrition: { ...state.nutrition, groceryChecks } };
    }
    case "save-routine":
      return { ...state, fitness: { ...state.fitness, routines: upsertById(state.fitness.routines, action.routine) } };
    case "delete-routine":
      return { ...state, fitness: { ...state.fitness, routines: state.fitness.routines.filter(({ id }) => id !== action.id) } };
    case "schedule-routine": {
      const { taskId, scheduledFor, planning } = action;
      const routine = state.fitness.routines.find(({ id }) => id === action.id);
      if (!routine || !isScheduledTime(scheduledFor) || state.tasks.some(({ id }) => id === taskId)) return state;
      const area = state.areas.find((name) => name.toLowerCase() === "fitness") ?? "Fitness";
      const workspace = reduce(state, { type: "add-area", name: area }, now, createId);
      const captured = reduce(workspace, { type: "capture-task", id: taskId, area, title: "Workout · " + routine.name,
        timing: { dueDate: null, estimateMinutes: routine.plannedMinutes } }, now, createId);
      const planned = reduce(captured, { type: "schedule-task", id: taskId, scheduledFor, planning }, now, createId);
      return { ...planned, fitness: { ...planned.fitness, bookings: [...planned.fitness.bookings, { routineId: routine.id, taskId }] } };
    }
    case "save-workout": {
      const { workout } = action;
      if (workout.taskId && state.fitness.workouts.some(({ taskId, id }) => taskId === workout.taskId && id !== workout.id)) return state;
      const task = workout.taskId ? state.tasks.find(({ id }) => id === workout.taskId) : null;
      const logged = { ...state, fitness: { ...state.fitness, workouts: upsertById(state.fitness.workouts, workout) } };
      const matchingBooking = state.fitness.bookings.some(({ routineId, taskId }) => routineId === workout.routineId && taskId === workout.taskId);
      return task && !task.done && matchingBooking ? reduce(logged, { type: "toggle-task", id: task.id }, now, createId) : logged;
    }
    case "delete-workout":
      return { ...state, fitness: { ...state.fitness, workouts: state.fitness.workouts.filter(({ id }) => id !== action.id) } };
    case "save-weigh-in":
      return { ...state, fitness: { ...state.fitness, weighIns: upsertById(state.fitness.weighIns, action.weighIn) } };
    case "delete-weigh-in":
      return { ...state, fitness: { ...state.fitness, weighIns: state.fitness.weighIns.filter(({ id }) => id !== action.id) } };
    case "save-milestone":
      return { ...state, milestones: upsertById(state.milestones, action.milestone) };
    case "delete-milestone":
      return { ...state, milestones: state.milestones.filter(({ id }) => id !== action.id) };
    case "mark-milestone": {
      const milestone = state.milestones.find(({ id }) => id === action.id);
      if (!milestone || milestone.taskIds.length || milestone.markedComplete === action.complete) return state;
      return { ...state, milestones: upsertById(state.milestones, { ...milestone, markedComplete: action.complete }) };
    }
    case "save-portfolio-entry": {
      const { entry } = action;
      if (portfolioCapacityIssue(state.portfolio, entry)) return state;
      return { ...state, portfolio: { ...state.portfolio, entries: upsertById(state.portfolio.entries, entry) } };
    }
    case "delete-portfolio-entry":
      return { ...state, portfolio: { ...state.portfolio, entries: state.portfolio.entries.filter(({ id }) => id !== action.id) } };
    case "set-portfolio-limits":
      return { ...state, portfolio: { ...state.portfolio, limits: action.limits } };
    case "save-study-plan": {
      const { plan } = action;
      const current = state.career.studyPlans.find(({ id }) => id === plan.id);
      const studyTaskId = current?.nextStudyAction === plan.nextStudyAction ? current.studyTaskId : null;
      const studyPlans = upsertById(state.career.studyPlans, { ...plan, studyTaskId, sessions: current?.sessions ?? [] });
      return { ...state, career: { ...state.career, studyPlans } };
    }
    case "delete-study-plan":
      return { ...state, career: { ...state.career, studyPlans: state.career.studyPlans.filter(({ id }) => id !== action.id) } };
    case "save-study-session":
    case "delete-study-session": {
      const plan = state.career.studyPlans.find(({ id }) => id === action.id);
      if (!plan) return state;
      const sessions = action.type === "save-study-session" ? upsertById(plan.sessions, action.session)
        : plan.sessions.filter(({ id }) => id !== action.sessionId);
      const studyPlans = upsertById(state.career.studyPlans, { ...plan, sessions });
      return { ...state, career: { ...state.career, studyPlans } };
    }
    case "create-study-task": {
      const plan = state.career.studyPlans.find(({ id }) => id === action.id);
      if (!plan?.nextStudyAction || plan.status === "completed" || state.tasks.some(({ id }) => id === plan.studyTaskId)) return state;
      const area = state.areas.find((item) => item.toLowerCase() === "learning") ?? "Learning";
      const studyTaskId = createId("t");
      const workspace = reduce(state, { type: "add-area", name: area }, now, createId);
      const captured = reduce(workspace, { type: "capture-task", id: studyTaskId, area, title: plan.nextStudyAction }, now, createId);
      if (captured === workspace) return state;
      const studyPlans = upsertById(captured.career.studyPlans, { ...plan, studyTaskId });
      return { ...captured, career: { ...captured.career, studyPlans } };
    }
    case "save-job-application": {
      const { application } = action;
      const previous = state.career.jobApplications.find(({ id }) => id === application.id);
      const events = previous?.events ?? [];
      const jobApplications = upsertById(state.career.jobApplications, { ...application, events });
      if (!previous || (previous.company === application.company && previous.role === application.role)) {
        return { ...state, career: { ...state.career, jobApplications } };
      }
      const kinds = new Map(events.map(({ kind, taskId }) => [taskId, kind]));
      const tasks = state.tasks.map((task) => {
        const kind = kinds.get(task.id);
        return kind && task.title === jobEventTitle(previous, kind) ? { ...task, title: jobEventTitle(application, kind) } : task;
      });
      return { ...state, tasks, career: { ...state.career, jobApplications } };
    }
    case "delete-job-application": {
      const application = state.career.jobApplications.find(({ id }) => id === action.id);
      if (!application) return state;
      const linkedIds = new Set(application.events.map(({ taskId }) => taskId));
      return {
        ...state,
        tasks: state.tasks.filter(({ id }) => !linkedIds.has(id)),
        career: { ...state.career, jobApplications: state.career.jobApplications.filter(({ id }) => id !== action.id) },
      };
    }
    case "schedule-job-event": {
      const application = state.career.jobApplications.find(({ id }) => id === action.id);
      const { event, scheduledFor, planning } = action;
      if (!application || !isScheduledTime(scheduledFor) || state.tasks.some(({ id }) => id === event.taskId)) return state;
      const area = state.areas.find((item) => item.toLowerCase() === "career") ?? "Career";
      const workspace = reduce(state, { type: "add-area", name: area }, now, createId);
      const captured = reduce(workspace, { type: "capture-task", id: event.taskId, area, title: jobEventTitle(application, event.kind) }, now, createId);
      const planned = reduce(captured, { type: "schedule-task", id: event.taskId, scheduledFor, planning }, now, createId);
      const jobApplications = upsertById(planned.career.jobApplications, { ...application, events: [...application.events, event] });
      return { ...planned, career: { ...planned.career, jobApplications } };
    }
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
    case "set-task-time": {
      const { id, minutes } = action;
      const task = state.tasks.find((item) => item.id === id);
      if (!task?.done || !task.completedAt || (minutes !== null && !isEstimateMinutes(minutes)) ||
        (task.timeSpentMinutes ?? null) === minutes) return state;
      const { timeSpentMinutes: _previous, ...baseline } = task;
      const updated = minutes === null ? baseline : { ...baseline, timeSpentMinutes: minutes };
      return { ...state, tasks: state.tasks.map((item) => item.id === id ? updated : item) };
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
      if (!created) return { ...state, tasks };
      const jobApplications = state.career.jobApplications.map((application) => {
        const event = application.events.find(({ taskId }) => taskId === current.id);
        return event ? { ...application, events: [...application.events, { ...event, taskId: created.id }] } : application;
      });
      const booking = state.fitness.bookings.find(({ taskId }) => taskId === current.id);
      const fitness = booking ? { ...state.fitness, bookings: [...state.fitness.bookings, { ...booking, taskId: created.id }] } : state.fitness;
      const commitment = state.faith.commitments.find(({ taskId }) => taskId === current.id);
      const faith = commitment ? { ...state.faith, commitments: [...state.faith.commitments, { ...commitment, taskId: created.id }] } : state.faith;
      const personalItem = state.personal.items.find(({ taskId }) => taskId === current.id);
      const personal = personalItem
        ? { ...state.personal, items: [...state.personal.items, { ...personalItem, taskId: created.id }] }
        : state.personal;
      return { ...state, tasks: [created, ...tasks], career: { ...state.career, jobApplications }, fitness, faith, personal };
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
      const personal = state.personal.items.find(({ taskId }) => taskId === action.id);
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.id) return task;
          const next = { ...task, title, ...action.timing };
          if (task.scheduledFor && personal && personalNeedsDate(personal.kind)) {
            const day = next.dueDate ?? task.scheduledFor.slice(0, 10);
            next.dueDate = day;
            next.scheduledFor = day + task.scheduledFor.slice(10);
          }
          return updateTaskAutomation(task, next, action.planning);
        }),
      };
    }
    case "schedule-task": {
      const { id, scheduledFor } = action;
      if (scheduledFor !== null && !isScheduledTime(scheduledFor)) return state;
      const task = state.tasks.find((item) => item.id === id);
      if (!task || ((task.scheduledFor ?? null) === scheduledFor && !action.planning)) return state;
      const personal = state.personal.items.find(({ taskId }) => taskId === id);
      const next = { ...task, scheduledFor };
      if (scheduledFor && personal && personalNeedsDate(personal.kind)) {
        next.dueDate = scheduledFor.slice(0, 10);
      }
      return { ...state, tasks: state.tasks.map((item) => item.id === id
        ? updateTaskAutomation(task, next, action.planning) : item) };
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
      const workspace = action.createArea ? reduce(state, { type: "add-area", name: action.area }, now, createId) : state;
      const area = action.createArea
        ? workspace.areas.find((name) => name.toLowerCase() === action.area.trim().toLowerCase()) ?? workspace.areas[0]
        : resolveArea(state, action.area);
      return {
        ...workspace,
        ideas: [
          {
            id: createId("i"),
            title,
            description: action.description.trim() || "Good ideas do not have to become commitments.",
            area,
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
    case "set-review-reminders":
      return { ...state, reviewReminders: readReviewReminders(action.settings) };
    case "save-review":
      return saveReview(state, now, action.kind, action.start, action.carryTaskIds, action.note);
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
        reviewHistory: recordUnfinishedPriorities(state, action.dayKey),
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
  const portfolio = next.portfolio === state.portfolio && next.projects === state.projects && next.tasks === state.tasks
    ? next.portfolio : withPortfolioLinks(next.portfolio, next.projects, next.tasks);
  const milestones = next.milestones === state.milestones && next.career === state.career && next.portfolio === state.portfolio
    && next.projects === state.projects && next.tasks === state.tasks
    ? next.milestones : withMilestoneLinks(next.milestones, next);
  const fitness = next.fitness === state.fitness && next.tasks === state.tasks ? next.fitness : withFitnessLinks(next.fitness, next.tasks);
  const faith = next.tasks === state.tasks ? next.faith : withFaithTaskLinks(next.faith, next.tasks);
  const personal = next.tasks === state.tasks ? next.personal : withPersonalTaskLinks(next.personal, next.tasks);
  return withLinkedProgress(career === next.career && portfolio === next.portfolio && milestones === next.milestones
    && fitness === next.fitness && faith === next.faith && personal === next.personal
    ? next : { ...next, career, portfolio, milestones, fitness, faith, personal });
}

export function advanceDay(state: AppState, now: Date): AppState {
  const dayKey = localDateKey(now);
  const type = state.user.dayKey ? "roll-day" : "set-day-key";
  return plannerReducer(state, { type, dayKey }, now);
}
