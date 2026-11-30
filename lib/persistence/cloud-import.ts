import { createImportClient } from "../supabase";
import { parseSnapshot } from "./backup";

type Client = ReturnType<typeof createImportClient>;
const PAGE_SIZE = 500;

async function readRows(
  client: Client,
  table: string,
  columns: string,
  userId: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const ids = new Set<unknown>();
  let expected: number | undefined;

  while (expected === undefined || rows.length < expected) {
    const { data, count, error } = await client
      .from(table)
      .select(columns, { count: "exact" })
      .eq("user_id", userId)
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error || count === null || !data) throw new Error(`Couldn’t read cloud ${table}.`);
    if ((expected !== undefined && expected !== count) || (!data.length && rows.length < count)) {
      throw new Error("Cloud data changed during import. Try loading it again.");
    }
    expected = count;
    for (const value of data) {
      const row = value as unknown as Record<string, unknown>;
      if (typeof row.id !== "string" || ids.has(row.id)) throw new Error(`Couldn’t verify cloud ${table}.`);
      ids.add(row.id);
      rows.push(row);
    }
  }

  if (rows.length !== expected) throw new Error(`Couldn’t verify cloud ${table}.`);
  return rows;
}

export async function readCloudPlanner(email: string, password: string) {
  const client = createImportClient();
  const { data: auth, error: authError } = await client.auth.signInWithPassword({ email, password });
  if (authError || !auth.user) throw new Error("Couldn’t sign in to the old account. Check the email and password.");
  const userId = auth.user.id;
  const { data: profile, error } = await client.from("profiles")
    .select("name, quarantine_days, onboarded, review_cleared_inbox, review_chose_tomorrow, review_archived_one, updated_at")
    .eq("id", userId)
    .maybeSingle();
  if (error || !profile) throw new Error("Couldn’t read the old account’s planner profile.");

  const [areas, projects, goals, ideas, tasks] = await Promise.all([
    readRows(client, "areas", "id, name", userId),
    readRows(client, "projects", "id, name, description, area, status", userId),
    readRows(client, "goals", "id, title, note, area, project_id, status", userId),
    readRows(client, "ideas", "id, title, description, area, status, captured_at", userId),
    readRows(client, "tasks", "id, title, area, project_id, goal_id, done, today, sort_order", userId),
  ]);

  const { data: check, error: checkError } = await client.from("profiles")
    .select("updated_at")
    .eq("id", userId)
    .maybeSingle();
  if (checkError || !check || check.updated_at !== profile.updated_at) {
    throw new Error("Couldn’t verify that the cloud planner stayed the same. Try loading it again.");
  }

  const preview = parseSnapshot({
    user: { name: profile.name, quarantineDays: profile.quarantine_days, onboarded: profile.onboarded, dayKey: "" },
    review: {
      clearedInbox: profile.review_cleared_inbox,
      choseTomorrow: profile.review_chose_tomorrow,
      archivedOne: profile.review_archived_one,
    },
    areas: areas.map((area) => area.name),
    projects,
    goals: goals.map((goal) => ({ ...goal, projectId: goal.project_id })),
    ideas: ideas.map((idea) => ({ ...idea, capturedAt: idea.captured_at })),
    tasks: tasks.map((task) => ({ ...task, projectId: task.project_id, goalId: task.goal_id, order: task.sort_order })),
  }, true);
  return { source: `cloud:${userId}`, preview };
}
