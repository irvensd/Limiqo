"""Smoke-test an exported Limiqo site in Chromium using only synthetic data."""

import json
import os
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

PLANNER_KEY = "limiqo.planner.web.v1"
BASE = sys.argv[1].rstrip("/")
ORIGIN = urlsplit(BASE).netloc


def text(page, label):
    return page.get_by_text(label, exact=True).filter(visible=True)


def guard_network(context):
    unexpected = []

    def handle(route):
        if urlsplit(route.request.url).netloc == ORIGIN:
            return route.continue_()
        unexpected.append(route.request.url)
        return route.abort()

    context.route("**/*", handle)
    return unexpected


def create_account_free_plan(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = guard_network(context)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(BASE)
    name = page.get_by_placeholder("Your name")
    name.fill("Tester")
    page.get_by_role("button", name="Begin", exact=True).click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()

    page.locator('a[href="/plan"]').filter(visible=True).click()
    page.locator('a[href="/plan/projects"]').filter(visible=True).click()
    page.get_by_role("button", name="Create project", exact=True).click()
    page.get_by_placeholder("What deserves a name?").fill("Smoke project")
    page.get_by_role("button", name="Create project", exact=True).last.click()
    text(page, "Smoke project").click()

    for number in range(1, 5):
        title = f"Smoke step {number}"
        page.get_by_placeholder("Add a step for this project").fill(title)
        text(page, "Add").click()
        expect(text(page, title)).to_be_visible()

    for remaining in range(3, 0, -1):
        text(page, "Add to Today").first.click()
        expect(text(page, "Add to Today")).to_have_count(remaining if remaining > 1 else 0)

    text(page, "Add to Today — swap a slot").click()
    expect(text(page, "Swap onto Today")).to_be_visible()
    page.get_by_role("button", name="Smoke step 4", exact=True).click()
    expect(text(page, "Swap onto Today")).to_have_count(0)

    context.set_offline(True)
    assert page.get_by_role("button", name="Smoke step 4", exact=True).count() == 0
    page.get_by_role("button", name="Back", exact=True).filter(visible=True).click()
    page.locator('a[href="/today"]').filter(visible=True).click()
    complete = page.get_by_role("button", name="Complete task", exact=True)
    expect(complete).to_have_count(3)
    complete.first.click()
    expect(text(page, "1 of 3 complete")).to_be_visible()
    source = page.get_by_label("From Smoke project", exact=True).filter(visible=True)
    source.first.click()
    expect(text(page, "1 of 4 steps complete")).to_be_visible()
    context.set_offline(False)
    page.goto(BASE + "/today")
    expect(text(page, "1 of 3 complete")).to_be_visible()

    page.locator('a[href="/plan"]').filter(visible=True).click()
    page.locator('a[href="/plan/goals"]').filter(visible=True).click()
    page.get_by_role("button", name="Add a goal", exact=True).click()
    page.get_by_placeholder("What are you actually aiming at?").fill("Smoke goal")
    page.get_by_placeholder("The next thing you would actually do").fill("Smoke goal step")
    page.get_by_role("button", name="Add goal", exact=True).click()
    expect(text(page, "Smoke goal")).to_be_visible()

    page.locator('a[href="/capture"]').filter(visible=True).click()
    page.locator('a[href="/capture/ideas"]').filter(visible=True).click()
    page.get_by_role("button", name="Capture idea", exact=True).click()
    page.get_by_placeholder("Name it. Do not build it yet.").fill("Smoke idea")
    page.get_by_role("button", name="Quarantine it", exact=True).click()
    expect(text(page, "Smoke idea")).to_be_visible()
    page.reload()
    expect(text(page, "Smoke idea")).to_be_visible()
    assert not requests and not errors, (requests, errors)
    context.close()
    print("PASS account-free onboarding, offline Today actions, reload persistence, goals and ideas")


def use_command_center(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    requests = guard_network(context)
    page = context.new_page()
    page.goto(BASE)
    page.get_by_placeholder("Your name").fill("Tester")
    page.get_by_role("button", name="Begin", exact=True).click()

    def tab(path):
        page.locator(f'a[href="/{path}"]').filter(visible=True).last.click()

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    for path in ["today", "plan", "capture", "life", "review"]:
        expect(page.locator(f'a[href="/{path}"]').filter(visible=True)).to_have_count(1)

    tab("life")
    button("New workspace").click()
    page.get_by_label("Workspace name").fill("Studio")
    button("Create workspace").click()
    page.get_by_label("Open plan for Studio").click()
    expect(page).to_have_url(BASE + "/plan?area=Studio")
    button("Capture a task").click()
    page.get_by_label("Task title").fill("Send studio demo")
    button("Save task").click()
    expect(page.get_by_label("Task title")).to_have_value("")
    button("Idea").click()
    page.get_by_label("Idea title").fill("Studio idea")
    button("Save idea").click()
    expect(page.get_by_label("Idea title")).to_have_value("")
    page.locator('a[href="/capture/ideas"]').filter(visible=True).click()
    expect(text(page, "Studio idea")).to_be_visible()

    tab("life")
    page.get_by_label("Open plan for Studio").click()
    page.get_by_role("checkbox", name="Complete Send studio demo", exact=True).click()
    button("Completed").click()
    expect(page.get_by_role("checkbox", name="Reopen Send studio demo", exact=True)).to_be_visible()

    tab("review")
    check = page.get_by_role("checkbox", name="Chose a first step for tomorrow")
    check.click()
    expect(text(page, "1 of 3 complete")).to_be_visible()
    page.reload()
    expect(check).to_be_checked()

    tab("life")
    button("Configure Studio").click()
    page.get_by_label("Workspace name").fill("Design Studio")
    page.get_by_role("switch", name="Show in Life").click()
    button("Save workspace").click()
    expect(button("Hidden workspaces (1)")).to_be_visible()
    button("Hidden workspaces (1)").click()
    expect(button("Configure Design Studio")).to_be_visible()

    tab("plan")
    button("Design Studio").click()
    button("Completed").click()
    page.get_by_role("checkbox", name="Reopen Send studio demo", exact=True).click()
    button("Up next").click()
    expect(page.get_by_role("checkbox", name="Complete Send studio demo", exact=True)).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS five tabs, workspace task and idea capture, Plan filters, Review persistence and workspace rename/hide")


def set_task_timing(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    button("Add your first task").click()
    page.get_by_label("Task title", exact=True).fill("Send proposal")
    button("Add due date or estimate").click()
    date_field = page.get_by_role("textbox", name="Due date", exact=True)
    estimate = page.get_by_role("textbox", name="Time estimate (minutes)", exact=True)
    date_field.fill("2030-02-30")
    estimate.fill("0")
    button("Save task").click()
    expect(text(page, "Enter a valid date in YYYY-MM-DD format.")).to_be_visible()
    expect(text(page, "Enter a positive whole number of minutes.")).to_be_visible()
    date_field.fill("2030-01-07")
    button("30 min").click()
    button("Save task").click()
    shown_timing = re.compile(r"^Due Mon, Jan 7(?:, 2030)? · 30 min$")
    capture = page.get_by_role("dialog")
    expect(capture.get_by_text(shown_timing)).to_be_visible()
    capture.get_by_role("button", name="Add to Today", exact=True).click()
    expect(capture).to_be_hidden()
    summary = page.get_by_text(shown_timing).filter(visible=True)
    expect(summary).to_be_visible()
    page.reload()
    expect(summary).to_be_visible()

    page.get_by_label("Edit today’s slot", exact=True).click()
    expect(date_field).to_have_value("2030-01-07")
    expect(estimate).to_have_value("30")
    button("No date").click()
    estimate.fill("45")
    button("Save").click()
    expect(text(page, "45 min")).to_be_visible()
    expect(summary).to_have_count(0)

    page.locator('a[href="/plan"]').filter(visible=True).click()
    button("On Today").click()
    plan_task = page.get_by_role("checkbox", name="Complete Send proposal", exact=True).locator("..")
    expect(text(plan_task, "45 min")).to_be_visible()
    button("Edit Send proposal").click()
    expect(date_field).to_have_value("")
    expect(estimate).to_have_value("45")
    estimate.fill("")
    button("Save changes").click()
    expect(capture).to_be_hidden()
    expect(text(plan_task, "45 min")).to_have_count(0)
    assert not requests, requests
    context.close()
    print("PASS task due date and estimate validation, Today and Plan editing, and reload persistence")


def schedule_a_task(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 18, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    button("Add your first task").click()
    page.get_by_label("Task title", exact=True).fill("Send proposal")
    button("Add due date or estimate").click()
    page.get_by_label("Due date", exact=True).fill("2026-12-04")
    button("30 min").click()
    button("Save task").click()
    button("Keep in Up next").click()

    page.locator('a[href="/plan"]').filter(visible=True).click()
    page.locator('a[href="/plan/calendar"]').filter(visible=True).click()
    thursday = page.get_by_role("button", name=re.compile(r"^Thursday, December 3, 2026"))
    thursday.click()
    button("Schedule a task").click()
    button("Schedule Send proposal").click()
    day = page.get_by_label("Scheduled date", exact=True)
    start = page.get_by_label("Start time", exact=True)
    expect(day).to_have_value("2026-12-03")
    start.fill("25:00")
    button("Save schedule").click()
    expect(text(page, "Enter a time like 2:00 PM or 14:00.")).to_be_visible()
    start.fill("2 p.m.")
    button("Save schedule").click()

    event = button("2:00 PM, Send proposal")
    expect(event).to_be_visible()
    expect(event.get_by_text("Due Fri, Dec 4 · 30 min", exact=True)).to_be_visible()
    expect(button("Thursday, December 3, 2026, 1 scheduled task")).to_be_visible()
    button("Next week").click()
    expect(text(page, "Dec 7 – Dec 13, 2026")).to_be_visible()
    expect(event).to_have_count(0)
    button("Previous week").click()
    expect(event).to_be_visible()

    page.reload()
    thursday.click()
    event.click()
    expect(day).to_have_value("2026-12-03")
    expect(start).to_have_value("2:00 PM")
    day.fill("2026-12-11")
    start.fill("9:15")
    button("Save schedule").click()
    expect(text(page, "Friday, December 11")).to_be_visible()
    moved = button("9:15 AM, Send proposal")
    moved.click()
    button("Remove from calendar").click()
    expect(moved).to_have_count(0)
    task = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks[0]")
    assert (task["scheduledFor"], task["dueDate"], task["estimateMinutes"], task["today"]) == (None, "2026-12-04", 30, False)
    assert not requests, requests
    context.close()
    print("PASS Plan Calendar scheduling, week navigation, reload, rescheduling and removal")


def surface_scheduled_priorities(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.install(time=datetime(2026, 12, 3, 5, 58, tzinfo=timezone.utc))

    def task(task_id, title, order, **fields):
        return {"id": task_id, "title": title, "area": "Life", "projectId": None, "goalId": None,
                "today": False, "done": False, "order": order, **fields}

    saved = {
        "revision": 1, "importedSources": [], "recovery": None,
        "state": {
            "user": {"name": "Tester", "quarantineDays": 14, "onboarded": True, "dayKey": "2026-12-02"},
            "areas": ["Life"], "projects": [], "goals": [], "ideas": [],
            "review": {"clearedInbox": False, "choseTomorrow": False, "archivedOne": False},
            "tasks": [
                task("prior", "Wednesday priority", 1, today=True),
                task("inbox", "Clear inbox", 2),
                task("proposal", "Send proposal", 3, scheduledFor="2026-12-03T14:00", dueDate="2026-12-04", estimateMinutes=30),
                task("call", "Morning call", 4, scheduledFor="2026-12-03T09:00"),
                task("done", "Already finished", 5, scheduledFor="2026-12-03T08:00", done=True),
                task("future", "Friday appointment", 6, scheduledFor="2026-12-04T11:00"),
            ],
        },
    }
    payload = json.dumps(json.dumps(saved))
    page.add_init_script(f"if (!localStorage.getItem('{PLANNER_KEY}')) localStorage.setItem('{PLANNER_KEY}', {payload})")
    page.goto(BASE + "/today")
    label = text(page, "Scheduled today")
    scheduled = label.locator("..")
    expect(text(page, "1 of 3 unfinished slots in use")).to_be_visible()
    expect(label).to_have_count(0)

    page.clock.fast_forward(180_000)
    expect(label).to_be_visible()
    expect(text(page, "0 of 3 unfinished slots in use")).to_be_visible()
    timing = "Scheduled at 2:00 PM · Due Fri, Dec 4 · 30 min"
    expect(text(scheduled, timing)).to_be_visible()
    expect(text(scheduled, "Already finished")).to_have_count(0)
    expect(text(scheduled, "Friday appointment")).to_have_count(0)
    assert scheduled.inner_text().index("Morning call") < scheduled.inner_text().index("Send proposal")
    expect(text(page, "Send proposal")).to_have_count(1)

    scheduled.get_by_role("button", name="Add to Today", exact=True).nth(1).click()
    expect(text(page, "1 of 3 unfinished slots in use")).to_be_visible()
    expect(text(scheduled, "Send proposal")).to_have_count(0)
    expect(text(page, timing)).to_be_visible()

    for title in ("Wednesday priority", "Clear inbox"):
        row = text(page, title).locator("xpath=../..")
        row.get_by_role("button", name="Add to Today", exact=True).click()
    expect(text(page, "3 of 3 unfinished slots in use")).to_be_visible()
    scheduled.get_by_role("button", name="Swap onto Today", exact=True).click()
    swap = page.get_by_role("dialog")
    swap.get_by_role("button", name="Clear inbox", exact=True).click()
    expect(swap).to_be_hidden()
    expect(label).to_have_count(0)
    expect(text(page, "3 of 3 unfinished slots in use")).to_be_visible()

    page.reload()
    expect(text(page, timing)).to_be_visible()
    items = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks")
    priorities = {item["id"] for item in items if item["today"] and not item["done"]}
    assert priorities == {"prior", "proposal", "call"}, priorities
    assert not requests, requests
    context.close()
    print("PASS scheduled tasks surface at local midnight, can be added or swapped, and persist as priorities")


def migrate_and_restore(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = guard_network(context)
    page = context.new_page()
    legacy = {
        "user": {"name": "Legacy profile", "quarantineDays": 21, "onboarded": True, "dayKey": str(date.today())},
        "areas": ["Custom area"],
        "projects": [{
            "id": "legacy-project", "name": "Legacy project", "description": "An imported project",
            "area": "Custom area", "status": "active", "progress": 0,
        }],
        "goals": [{
            "id": "legacy-goal", "title": "Legacy goal", "note": "",
            "area": "Custom area", "status": "active", "projectId": "legacy-project", "progress": 0,
        }],
        "tasks": [{
            "id": "legacy-task", "title": "Legacy step", "area": "Custom area",
            "projectId": "legacy-project", "goalId": "legacy-goal", "done": True, "today": False, "order": 1,
        }],
        "ideas": [],
        "review": {"clearedInbox": True, "choseTomorrow": False, "archivedOne": True},
    }
    legacy_json = json.dumps(legacy)
    page.add_init_script(f"localStorage.setItem('limiqo.v2.fixture', {json.dumps(legacy_json)})")
    page.goto(BASE)
    page.get_by_role("button", name="Bring over existing lists").click()
    expect(text(page, "Legacy profile")).to_be_visible()
    page.get_by_role("button", name="Preview lists", exact=True).click()
    expect(text(page, "1 projects · 1 goals · 1 steps · 0 ideas")).to_be_visible()
    assert page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')") is None
    page.get_by_role("button", name="Import lists", exact=True).click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    expect(page.get_by_text("Legacy profile.", exact=False)).to_be_visible()
    page.goto(BASE + "/data")
    expect(text(page, "Imported")).to_be_visible()
    assert page.evaluate("localStorage.getItem('limiqo.v2.fixture')") == legacy_json

    with page.expect_download() as backup:
        page.get_by_role("button", name="Export backup").click()
    backup_json = Path(backup.value.path()).read_text()
    exported = json.loads(backup_json)
    assert exported["version"] == 1
    saved = exported["state"]
    assert saved["projects"][0]["progress"] == 100
    assert saved["tasks"][0]["completedAt"] is None
    assert saved["user"]["quarantineDays"] == 21
    assert saved["review"]["archivedOne"] is True

    before = page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')")
    page.get_by_placeholder("Paste backup JSON").fill("{")
    page.get_by_role("button", name="Preview backup").click()
    expect(text(page, "This data is not valid JSON.")).to_be_visible()
    assert page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')") == before

    exported["state"]["user"]["name"] = "Restored profile"
    page.get_by_placeholder("Paste backup JSON").fill(json.dumps(exported))
    page.get_by_role("button", name="Preview backup").click()
    page.get_by_role("button", name="Replace planner", exact=True).click()
    expect(text(page, "Planner restored.")).to_be_visible()
    page.get_by_role("button", name="Restore the planner from before the last import").click()
    page.get_by_role("button", name="Replace planner", exact=True).click()
    expect(text(page, "Planner restored.")).to_be_visible()
    page.goto(BASE + "/today")
    expect(page.get_by_text("Legacy profile.", exact=False)).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS legacy import, durable receipt, JSON export, malformed restore and recovery copy")


def first_task_and_idea_guidance(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    requests = guard_network(context)
    page = context.new_page()
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def save_task(title):
        page.get_by_label("Task title", exact=True).fill(title)
        button("Save task").click()
        confirmation = text(page, "Task saved to Up next.")
        expect(confirmation).to_be_visible()
        return confirmation.locator("..")

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    button("Add your first task").click()
    first = save_task("First task")
    first.get_by_role("button", name="Add to Today", exact=True).click()
    expect(text(page, "1 of 3 unfinished slots in use")).to_be_visible()

    page.locator('a[href="/capture"]').filter(visible=True).click()
    for title in ["Second task", "Third task"]:
        confirmation = save_task(title)
        confirmation.get_by_role("button", name="Add to Today", exact=True).click()
        expect(text(page, "Added to Today.")).to_be_visible()
    save_task("Fourth task")
    button("Swap onto Today").click()
    button("First task").click()
    expect(button("Swap onto Today")).to_have_count(0)
    save_task("Later task")
    button("Keep in Up next").click()

    stored = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks")
    assert {row['title'] for row in stored if row['today']} == {"Second task", "Third task", "Fourth task"}
    assert {row['title'] for row in stored if not row['today']} == {"First task", "Later task"}

    button("Idea").click()
    guidance = "Idea Quarantine saves ideas for later. It will be marked ready to review in 14 days. You can review it sooner."
    expect(text(page, guidance)).to_be_visible()
    page.get_by_label("Idea title", exact=True).fill("Idea to revisit")
    button("Save idea").click()
    expect(text(page, "Idea saved to Idea Quarantine.")).to_be_visible()
    page.locator('a[href="/capture/ideas"]').filter(visible=True).click()
    expect(text(page, "Idea to revisit")).to_be_visible()
    button("Capture idea").click()
    expect(text(page, guidance)).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS first task, direct placement, full Today swap, keeping a task for later and idea guidance")


def retry_failed_write(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = guard_network(context)
    page = context.new_page()
    page.add_init_script(f"""
        const original = Storage.prototype.setItem;
        let failOnce = true;
        Storage.prototype.setItem = function (key, value) {{
          if (key === '{PLANNER_KEY}' && failOnce) {{
            failOnce = false;
            throw new Error('synthetic storage failure');
          }}
          return original.call(this, key, value);
        }};
    """)
    page.goto(BASE)
    name = page.get_by_placeholder("Your name")
    name.fill("Tester")
    begin = page.get_by_role("button", name="Begin", exact=True)
    begin.click()
    expect(text(page, "This change couldn’t be saved. Your previous lists are still available.")).to_be_visible()
    expect(name).to_have_value("Tester")
    assert page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')") is None
    begin.click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS a failed write leaves the planner unchanged and can be retried")


def preserve_unreadable_storage(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = guard_network(context)
    page = context.new_page()
    page.add_init_script(f"localStorage.setItem('{PLANNER_KEY}', 'malformed document')")
    page.goto(BASE)
    expect(text(page, "Planner unavailable")).to_be_visible()
    assert page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')") == "malformed document"
    page.evaluate(f"localStorage.removeItem('{PLANNER_KEY}')")
    page.get_by_role("button", name="Try again", exact=True).click()
    expect(page.get_by_role("button", name="Begin", exact=True)).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS unreadable storage stays recoverable without being replaced by a blank planner")


with sync_playwright() as playwright:
    executable = os.getenv("CHROMIUM_PATH")
    browser = playwright.chromium.launch(executable_path=executable, args=["--no-proxy-server"])
    create_account_free_plan(browser)
    use_command_center(browser)
    first_task_and_idea_guidance(browser)
    set_task_timing(browser)
    schedule_a_task(browser)
    surface_scheduled_priorities(browser)
    migrate_and_restore(browser)
    retry_failed_write(browser)
    preserve_unreadable_storage(browser)
    browser.close()
