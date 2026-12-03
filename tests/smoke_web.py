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


def set_schedule_date(page, value):
    field = page.get_by_label("First scheduled date", exact=True)
    field.click()
    field.press("Control+a")
    page.keyboard.insert_text(value)
    expect(field).to_have_value(value)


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
    complete = page.get_by_role("checkbox", name=re.compile(r"^Complete Smoke step \d$"))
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
    tools = page.get_by_role("tab", name="Tools", exact=True)
    workspaces = page.get_by_role("tab", name="Workspaces", exact=True)
    expect(tools).to_have_attribute("aria-selected", "true")
    expect(page.get_by_role("link", name="Finance", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Learning", exact=True)).to_have_attribute("href", "/learning")
    workspaces.click()
    expect(workspaces).to_have_attribute("aria-selected", "true")
    expect(page.get_by_role("link", name="Finance", exact=True)).to_have_count(0)
    button("New workspace").click()
    page.get_by_label("Workspace name").fill("Studio")
    button("Create workspace").click()
    page.get_by_label("Open plan for Studio").click()
    expect(page).to_have_url(BASE + "/plan?area=Studio")
    expect(button("Filter workspace: Studio")).to_have_attribute("aria-expanded", "false")
    expect(page.get_by_role("link", name="Calendar", exact=True)).to_have_attribute("href", "/plan/calendar?area=Studio")
    button("Capture a task").click()
    workspace = button("Workspace: Studio")
    expect(workspace).to_have_attribute("aria-expanded", "false")
    workspace.click()
    workspace_choices = page.get_by_label("Workspace", exact=True)
    workspace_choices.get_by_role("button", name="Career", exact=True).click()
    expect(button("Workspace: Career")).to_have_attribute("aria-expanded", "false")
    button("Workspace: Career").click()
    workspace_choices.get_by_role("button", name="Studio", exact=True).click()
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
    workspaces.click()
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
    workspaces.click()
    button("Configure Studio").click()
    page.get_by_label("Workspace name").fill("Design Studio")
    page.get_by_role("switch", name="Show in Life").click()
    button("Save workspace").click()
    expect(button("Hidden workspaces (1)")).to_be_visible()
    button("Hidden workspaces (1)").click()
    expect(button("Configure Design Studio")).to_be_visible()

    tab("plan")
    page.get_by_role("button", name=re.compile(r"^Filter workspace: ")).filter(visible=True).click()
    page.get_by_label("Filter by workspace", exact=True).get_by_role("button", name="Design Studio", exact=True).click()
    expect(button("Filter workspace: Design Studio")).to_have_attribute("aria-expanded", "false")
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

    page.get_by_role("button", name="Edit Send proposal on Today", exact=True).click()
    expect(date_field).to_have_value("2030-01-07")
    expect(estimate).to_have_value("30")
    button("No date").click()
    estimate.fill("45")
    button("Save").click()
    expect(text(page, "45 min")).to_be_visible()
    expect(summary).to_have_count(0)

    page.locator('a[href="/plan"]').filter(visible=True).click()
    button("On Today").click()
    plan_task = button("Edit Send proposal").locator("..")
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
    expect(thursday).to_have_attribute("aria-selected", "true")
    queue = page.get_by_role("heading", name="Needs a time", exact=True).locator("xpath=../..")
    expect(queue.get_by_role("button", name="Set time for Send proposal", exact=True)).to_be_visible()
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
    expect(queue.get_by_role("button", name="Set time for Send proposal", exact=True)).to_have_count(0)
    button("Add to Today: Send proposal").click()
    expect(text(event.locator(".."), "On Today")).to_be_visible()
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
    expect(queue.get_by_role("button", name="Set time for Send proposal", exact=True)).to_be_visible()
    task = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks[0]")
    assert (task["scheduledFor"], task["dueDate"], task["estimateMinutes"], task["today"]) == (None, "2026-12-04", 30, True)
    assert not requests, requests
    context.close()
    print("PASS Plan Calendar agenda, untimed tasks, Add to Today, week navigation, reload, rescheduling and removal")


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
    expect(text(page, "2 slots open")).to_be_visible()
    expect(label).to_have_count(0)

    page.clock.fast_forward(180_000)
    expect(label).to_be_visible()
    expect(text(page, "3 slots open")).to_be_visible()
    timing = "Scheduled at 2:00 PM · Due Fri, Dec 4 · 30 min"
    expect(text(scheduled, timing)).to_be_visible()
    expect(text(scheduled, "Already finished")).to_have_count(0)
    expect(text(scheduled, "Friday appointment")).to_have_count(0)
    assert scheduled.inner_text().index("Morning call") < scheduled.inner_text().index("Send proposal")
    expect(text(page, "Send proposal")).to_have_count(1)

    page.get_by_role("button", name="Choose a priority", exact=True).click()
    chooser = page.get_by_role("dialog")
    chooser.get_by_role("button", name="Add Send proposal to Today", exact=True).click()
    expect(chooser).to_be_hidden()
    expect(text(page, "2 slots open")).to_be_visible()
    expect(text(page, "Next priority")).to_be_visible()
    expect(text(scheduled, "Send proposal")).to_have_count(0)
    expect(text(page, timing)).to_be_visible()

    for title in ("Wednesday priority", "Clear inbox"):
        row = text(page, title).locator("xpath=../..")
        row.get_by_role("button", name="Add to Today", exact=True).click()
    expect(text(page, "0 slots open")).to_be_visible()
    scheduled.get_by_role("button", name="Swap onto Today", exact=True).click()
    swap = page.get_by_role("dialog")
    swap.get_by_role("button", name="Clear inbox", exact=True).click()
    expect(swap).to_be_hidden()
    expect(label).to_have_count(0)
    expect(text(page, "0 slots open")).to_be_visible()

    page.reload()
    expect(text(page, timing)).to_be_visible()
    items = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks")
    priorities = {item["id"] for item in items if item["today"] and not item["done"]}
    assert priorities == {"prior", "proposal", "call"}, priorities
    assert not requests, requests
    context.close()
    print("PASS scheduled tasks surface at local midnight, can be added or swapped, and persist as priorities")


def check_phase3_planning(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.install(time=datetime(2026, 12, 3, 19, 49, tzinfo=timezone.utc))
    tasks = [
        {"id": "call", "title": "Planning call", "order": 1, "scheduledFor": "2026-12-03T14:00", "estimateMinutes": 30},
        {"id": "brief", "title": "Review brief", "order": 2, "dueDate": "2026-12-04", "estimateMinutes": 30},
        {"id": "large", "title": "Write handbook", "order": 3, "dueDate": "2026-12-03", "estimateMinutes": 150},
    ]
    for task in tasks:
        task.update(area="Life", projectId=None, goalId=None, today=False, done=False)
    document = {"revision": 1, "importedSources": [], "recovery": None, "state": {
        "user": {"name": "Tester", "quarantineDays": 14, "onboarded": True, "dayKey": "2026-12-03"},
        "areas": ["Life"], "projects": [], "goals": [], "ideas": [], "tasks": tasks,
        "review": {"clearedInbox": False, "choseTomorrow": False, "archivedOne": False},
    }}
    payload = json.dumps(json.dumps(document))
    page.add_init_script(f"if (!localStorage.getItem('{PLANNER_KEY}')) localStorage.setItem('{PLANNER_KEY}', {payload})")
    page.goto(BASE + "/today")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    button("Set time").click()
    available = page.get_by_label("Available minutes", exact=True)
    available.fill("1500")
    button("Save time").click()
    expect(text(page, "Enter 0 to 1440 whole minutes.")).to_be_visible()
    available.fill("100")
    button("Save time").click()
    expect(text(page, "70 min left of 100 min")).to_be_visible()
    suggestions = text(page, "Suggested priorities").locator("..")
    expect(text(suggestions, "Review brief")).to_be_visible()
    expect(text(suggestions, "Due tomorrow · 30 min")).to_be_visible()
    expect(text(suggestions, "Write handbook")).to_have_count(0)
    page.reload()
    expect(text(page, "70 min left of 100 min")).to_be_visible()

    page.locator('a[href="/plan"]').filter(visible=True).click()
    page.locator('a[href="/plan/calendar"]').filter(visible=True).click()
    expect(text(page, "2:00 PM–2:30 PM")).to_be_visible()
    button("Schedule a task").click()
    button("Schedule Review brief").click()
    start = page.get_by_label("Start time", exact=True)
    start.fill("2:15 PM")
    expect(text(page, "Overlaps with Planning call.")).to_be_visible()
    expect(button("Save despite overlap")).to_be_visible()
    start.fill("2:30 PM")
    expect(text(page, "Overlaps with Planning call.")).to_have_count(0)
    button("Repeat and reminders").click()
    button("Weekly").click()
    page.get_by_label("Scheduled task reminder", exact=True).get_by_role("button", name="10 min before", exact=True).click()
    page.get_by_label("Deadline reminder · 9:00 AM on the due date", exact=True).get_by_role("button", name="At time", exact=True).click()
    button("Save schedule").click()
    expect(text(page, "2:30 PM–3:00 PM")).to_be_visible()

    page.goto(BASE + "/today")
    expect(text(page, "40 min left of 100 min")).to_be_visible()
    expect(text(page, "Reminders")).to_be_visible()
    page.clock.fast_forward(31 * 60_000)
    expect(text(page, "Scheduled task reminder · Review brief")).to_be_visible()
    scheduled = text(page, "Scheduled today").locator("..")
    brief = text(scheduled, "Review brief").locator("xpath=../..")
    brief.get_by_role("button", name="Add to Today", exact=True).click()
    page.get_by_role("checkbox", name="Complete Review brief", exact=True).click()
    expect(text(page, "1 of 1 complete")).to_be_visible()
    saved = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks")
    next_tasks = [task for task in saved if task["title"] == "Review brief" and not task["done"]]
    assert len(next_tasks) == 1, next_tasks
    assert next_tasks[0]["scheduledFor"] == "2026-12-10T14:30"
    assert next_tasks[0]["dueDate"] == "2026-12-11"
    assert next_tasks[0]["automation"]["scheduleReminder"] == 10
    assert next_tasks[0]["automation"]["deadlineReminder"] == 0
    assert not requests, requests
    context.close()
    print("PASS Phase 3 capacity, explained suggestions, overlap warnings, browser reminders and weekly recurrence")


def check_encrypted_finance(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 3, 18, tzinfo=timezone.utc))
    page.goto(BASE)
    passphrase = "synthetic-test-passphrase"

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/finance"]').filter(visible=True).click()
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    page.get_by_label("Confirm Finance passphrase", exact=True).fill("different-test-passphrase")
    button("Create encrypted ledger").click()
    expect(text(page, "The passphrases must match.")).to_be_visible()
    page.get_by_label("Confirm Finance passphrase", exact=True).fill(passphrase)
    button("Create encrypted ledger").click()

    expect(page.get_by_role("heading", name="Available cash", exact=True)).to_be_visible()
    expect(button("Add transaction")).to_have_count(0)
    expect(button("Forecast & budgets")).to_have_count(0)
    button("Add an account").click()
    page.get_by_label("Account name", exact=True).fill("Test checking")
    button("Save account").click()
    expect(button("Add transaction")).to_be_visible()
    expect(button("Add an account")).to_have_count(0)
    button("Finance tools").click()
    button("Categories").click()
    button("Add category").click()
    page.get_by_label("Category name", exact=True).fill("Test utilities")
    button("Save category").click()
    expect(button("Rename category Test utilities")).to_be_visible()
    button("Back to Finance tools").click()
    button("Back to Finance overview").click()

    def add_entry(title, amount, kind, category):
        button("Add transaction").click()
        button(kind).click()
        page.get_by_label("Transaction name", exact=True).fill(title)
        page.get_by_label("Amount (USD)", exact=True).fill(amount)
        button("Test checking").click()
        button(category).click()
        button("Save transaction").click()

    add_entry("December paycheck", "1250.10", "Income", "Paycheck")
    add_entry("Décembre utilities", "45.05", "Expense", "Test utilities")
    expect(page.get_by_label("Available cash $1,205.05", exact=True)).to_be_visible()
    expect(page.get_by_label("This month’s spending $45.05", exact=True)).to_be_visible()
    button("Transactions").click()
    expect(button("Edit Décembre utilities")).to_be_visible()
    expect(page.get_by_label("Monthly income $1,250.10", exact=True)).to_be_visible()
    expect(page.get_by_label("Monthly expenses $45.05", exact=True)).to_be_visible()
    expect(page.get_by_label("Net cash flow $1,205.05", exact=True)).to_be_visible()

    button("Edit Décembre utilities").click()
    page.get_by_label("Amount (USD)", exact=True).fill("45.151")
    button("Save changes").click()
    expect(text(page, "Enter a positive USD amount with up to two decimal places.")).to_be_visible()
    page.get_by_label("Amount (USD)", exact=True).fill("45.15")
    button("Save changes").click()
    expect(page.get_by_label("Net cash flow $1,204.95", exact=True)).to_be_visible()
    button("Previous month").click()
    expect(page.get_by_label("Net cash flow $0.00", exact=True)).to_be_visible()
    button("Next month").click()
    expect(page.get_by_label("Net cash flow $1,204.95", exact=True)).to_be_visible()

    sealed = page.evaluate("""() => new Promise((resolve, reject) => {
        const request = indexedDB.open("limiqo-finance");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const get = request.result.transaction("vault").objectStore("vault").get("ledger");
            get.onsuccess = () => { resolve(get.result); request.result.close(); };
            get.onerror = () => reject(get.error);
        };
    })""")
    assert set(sealed) == {"revision", "ciphertext", "salt"}
    assert len(sealed["ciphertext"]) > 100 and len(sealed["salt"]) == 24
    for name in ("December paycheck", "Test checking", "Décembre utilities", passphrase):
        assert name not in json.dumps(sealed)
        assert name not in page.evaluate(f"localStorage.getItem('{PLANNER_KEY}')")

    page.reload()
    expect(button("Unlock ledger")).to_be_visible()
    expect(button("Edit December paycheck")).to_have_count(0)
    page.get_by_label("Finance passphrase", exact=True).fill("wrong-test-passphrase")
    button("Unlock ledger").click()
    expect(text(page, "Finance couldn’t unlock. Check your passphrase.")).to_be_visible()
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    button("Unlock ledger").click()
    expect(page.get_by_label("Available cash $1,204.95", exact=True)).to_be_visible()
    button("Lock Finance").click()
    expect(button("Unlock ledger")).to_be_visible()

    page.goto(BASE + "/data")
    with page.expect_download() as backup:
        button("Export backup").click()
    payload = Path(backup.value.path()).read_text()
    assert "December paycheck" not in payload and "Test checking" not in payload and "finance" not in json.loads(payload)["state"]
    assert not requests, requests
    context.close()
    print("PASS encrypted Finance setup, accounts, categories, exact monthly totals, edits, unlock and backup isolation")


def check_recurring_finance(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.install(time=datetime(2026, 12, 2, 14, 57, tzinfo=timezone.utc))
    page.goto(BASE)
    passphrase = "synthetic-test-schedule-passphrase"

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.goto(BASE + "/finance")
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    page.get_by_label("Confirm Finance passphrase", exact=True).fill(passphrase)
    button("Create encrypted ledger").click()
    button("Paychecks & bills").click()

    def schedule(entry, title, amount, date, frequency, reminder=None):
        button(entry).click()
        page.get_by_label("Schedule name", exact=True).fill(title)
        page.get_by_label("Expected amount (USD)", exact=True).fill(amount)
        set_schedule_date(page, date)
        button(frequency).click()
        if reminder:
            button(reminder).click()
        button("Save schedule").click()
        expect(button("Edit schedule " + title)).to_be_visible()

    schedule("Add income source", "Regular payroll", "1250.10", "2026-12-02", "Every 2 weeks")
    schedule("Add income source", "Studio income", "500.00", "2026-12-15", "Monthly")
    schedule("Add bill", "Fiber service", "69.09", "2026-12-03", "Monthly", "1 day before")
    expect(text(page, "Due · Dec 3, 2026 · Monthly")).to_be_visible()
    button("Back to Finance overview").click()
    bills = page.get_by_role("heading", name="Upcoming bills", exact=True).locator("xpath=../..")
    expect(text(bills, "Fiber service")).to_be_visible()
    expect(text(bills, "Due Dec 3")).to_be_visible()
    expect(text(bills, "Regular payroll")).to_have_count(0)
    button("Paychecks & bills").click()
    page.clock.fast_forward(181_000)
    expect(text(page, "Finance reminder · Review what’s due.")).to_be_visible()

    button("Record paycheck · Regular payroll").click()
    expect(text(page, "Next payday · Dec 16, 2026 · Every 2 weeks")).to_be_visible()
    button("Mark paid · Fiber service").click()
    expect(text(page, "Due · Jan 3, 2027 · Monthly")).to_be_visible()
    button("Recorded payments (2)").click()
    expect(text(page, "Received · Dec 2, 2026")).to_be_visible()
    expect(text(page, "Paid · Dec 2, 2026")).to_be_visible()
    button("Edit recorded Fiber service").click()
    page.get_by_label("Amount (USD)", exact=True).fill("70.09")
    button("Save changes").click()
    expect(button("Recorded payments (2)")).to_be_visible()
    button("Back to Finance overview").click()
    expect(text(bills, "Due Jan 3")).to_be_visible()
    button("Transactions").click()
    expect(page.get_by_label("Monthly income $1,250.10", exact=True)).to_be_visible()
    expect(page.get_by_label("Monthly expenses $70.09", exact=True)).to_be_visible()
    expect(page.get_by_label("Net cash flow $1,180.01", exact=True)).to_be_visible()

    page.reload()
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    button("Unlock ledger").click()
    button("Paychecks & bills").click()
    expect(button("Recorded payments (2)")).to_be_visible()
    expect(text(page, "Due · Jan 3, 2027 · Monthly")).to_be_visible()
    expect(text(page, "Next payday · Dec 15, 2026 · Monthly")).to_be_visible()
    button("Edit schedule Fiber service").click()
    button("Pause schedule").click()
    expect(text(page, "Paused · Monthly")).to_be_visible()
    expect(button("Mark paid · Fiber service")).to_have_count(0)
    expect(button("Recorded payments (2)")).to_be_visible()
    button("Back to Finance overview").click()
    expect(text(bills, "Fiber service")).to_have_count(0)
    assert not requests, requests
    context.close()
    print("PASS multiple income sources, recurring bills, private browser reminder, paid history and encrypted reload")


def compare_debt_payoff(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 18, tzinfo=timezone.utc))
    page.goto(BASE)
    passphrase = "synthetic-debt-test-passphrase"

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.goto(BASE + "/finance")
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    page.get_by_label("Confirm Finance passphrase", exact=True).fill(passphrase)
    button("Create encrypted ledger").click()
    button("Finance tools").click()
    button("Debt payoff").click()

    def add_debt(name, balance, rate):
        button("Add debt").click()
        page.get_by_label("Debt name", exact=True).fill(name)
        page.get_by_label("Balance (USD)", exact=True).fill(balance)
        page.get_by_label("APR (%)", exact=True).fill(rate)
        page.get_by_label("Minimum monthly payment (USD)", exact=True).fill("10")
        button("Save debt").click()
        expect(button("Edit debt " + name)).to_be_visible()

    add_debt("Small balance", "100.00", "0")
    add_debt("High APR card", "200.00", "12")
    button("Set extra payment").click()
    page.get_by_label("Extra monthly payment (USD)", exact=True).fill("80")
    button("Update comparison").click()
    expect(page.get_by_label("Snowball total interest $5.01", exact=True)).to_be_visible()
    expect(page.get_by_label("Avalanche total interest $3.35", exact=True)).to_be_visible()
    expect(text(page, "April 2027")).to_have_count(2)
    expect(text(page, "First priority · Small balance")).to_be_visible()
    expect(text(page, "First priority · High APR card")).to_be_visible()

    page.reload()
    page.get_by_label("Finance passphrase", exact=True).fill(passphrase)
    button("Unlock ledger").click()
    button("Finance tools").click()
    button("Debt payoff").click()
    expect(page.get_by_label("Avalanche total interest $3.35", exact=True)).to_be_visible()
    button("Edit debt Small balance").click()
    page.get_by_label("Balance (USD)", exact=True).fill("0.00")
    button("Save debt").click()
    expect(text(page, "$200.00 outstanding")).to_be_visible()
    expect(text(page, "$90.00 total monthly payment · $80.00 extra")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS protected debt balances, exact payoff comparisons, extra payments and reload")


def check_finance_forecast_and_recovery(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
    requests = guard_network(context)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    vault_passphrase = "synthetic-test-vault"
    backup_passphrase = "synthetic-backup-secret"
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    def pick(label, name, mime, contents):
        with page.expect_file_chooser() as chooser:
            button(label).click()
        chooser.value.set_files({"name": name, "mimeType": mime, "buffer": contents})

    page.get_by_placeholder("Your name").fill("Finance tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.goto(BASE + "/finance")
    fill("Finance passphrase", vault_passphrase)
    fill("Confirm Finance passphrase", vault_passphrase)
    button("Create encrypted ledger").click()

    button("Finance tools").click()
    button("Accounts").click()
    button("Edit account Cash").click()
    fill("Closing balance (USD)", "100")
    fill("Balance date", "2026-11-30")
    button("Save changes").click()
    expect(button("Edit account Cash").get_by_text("$100.00")).to_be_visible()
    button("Add account").click()
    fill("Account name", "Protected savings")
    fill("Closing balance (USD)", "200")
    button("Net worth only").click()
    button("Save account").click()
    expect(button("Edit account Protected savings")).to_be_visible()

    button("Back to Finance tools").click()
    button("Savings & net worth").click()
    button("Add savings goal").click()
    button("Emergency fund").click()
    fill("Goal name", "Emergency reserve")
    fill("Target amount (USD)", "500")
    fill("Saved so far (USD)", "200")
    button("Save goal").click()
    expect(text(page, "$200.00 of $500.00 · 40%")).to_be_visible()

    button("Back to Finance tools").click()
    button("Import & backup").click()
    csv = (
        "date,title,type,amount,account,category\n"
        "2026-12-01,Test groceries,expense,25,Cash,Groceries\n"
        "2026-12-01,Test groceries,expense,25,Cash,Groceries\n"
        "2026-12-32,Invalid row,expense,20,Cash,Groceries\n"
    ).encode()
    pick("Choose CSV file", "test.csv", "text/csv", csv)
    expect(text(page, "1 ready · 1 duplicate · 1 invalid")).to_be_visible()
    expect(text(page, "Income $0.00 · Expenses $25.00")).to_be_visible()
    button("Import 1 transaction").click()
    expect(text(page, "Imported 1 transaction.")).to_be_visible()
    with page.expect_download() as csv_download:
        button("Export transactions CSV").click()
    csv_output = Path(csv_download.value.path()).read_bytes()
    assert b'Test groceries' in csv_output
    pick("Choose CSV file", "export.csv", "text/csv", csv_output)
    expect(text(page, "0 ready · 1 duplicate · 0 invalid")).to_be_visible()
    button("Close preview").click()

    button("Back to Finance tools").click()
    button("Back to Finance overview").click()
    button("Paychecks & bills").click()
    button("Add bill").click()
    fill("Schedule name", "Scheduled groceries")
    fill("Expected amount (USD)", "120")
    set_schedule_date(page, "2026-12-02")
    button("Groceries").click()
    button("Save schedule").click()
    expect(button("Edit schedule Scheduled groceries")).to_be_visible()

    button("Back to Finance overview").click()
    expect(page.get_by_label("Available cash $75.00", exact=True)).to_be_visible()
    button("Finance tools").click()
    button("Forecast & budgets").click()
    expect(page.get_by_label("Projected balance -$45.00", exact=True)).to_be_visible()
    expect(text(page, "Projected shortfall of $45.00 on Dec 2.")).to_be_visible()
    button("Add budget").click()
    button("Groceries").click()
    fill("Monthly limit (USD)", "100")
    button("Save budget").click()
    expect(text(page, "$75.00 left")).to_be_visible()
    expect(text(page, "$45.00 projected over budget")).to_be_visible()
    button("Back to Finance tools").click()
    button("Savings & net worth").click()
    expect(page.get_by_label("Net worth $275.00", exact=True)).to_be_visible()

    button("Back to Finance tools").click()
    button("Import & backup").click()
    button("Create Finance backup").click()
    fill("Backup passphrase", backup_passphrase)
    fill("Confirm backup passphrase", backup_passphrase)
    with page.expect_download(timeout=30000) as backup_download:
        button("Save encrypted backup").click()
    backup = Path(backup_download.value.path()).read_bytes()
    assert json.loads(backup)["format"] == "limiqo-finance-backup"
    assert all(secret not in backup for secret in (b"Protected savings", b"Emergency reserve", b"Test groceries", backup_passphrase.encode()))

    button("Back to Finance tools").click()
    button("Savings & net worth").click()
    button("Edit savings goal Emergency reserve").click()
    fill("Saved so far (USD)", "400")
    button("Save goal").click()
    expect(text(page, "$400.00 of $500.00 · 80%")).to_be_visible()
    button("Back to Finance tools").click()
    button("Import & backup").click()
    pick("Choose Finance backup", "finance.json", "application/json", backup)
    fill("Backup passphrase", "synthetic-wrong-password")
    button("Preview restore").click()
    expect(text(page, "Couldn’t unlock the backup. Check the passphrase or choose another copy.")).to_be_visible(timeout=15000)
    fill("Backup passphrase", backup_passphrase)
    button("Preview restore").click()
    expect(text(page, "Net worth $275.00 · Savings progress $200.00")).to_be_visible(timeout=15000)
    button("Replace Finance ledger").click()
    expect(text(page, "Finance restored. Backup totals verified.")).to_be_visible()

    page.reload()
    fill("Finance passphrase", vault_passphrase)
    button("Unlock ledger").click()
    expect(page.get_by_label("This month’s spending $25.00", exact=True)).to_be_visible()
    button("Finance tools").click()
    button("Savings & net worth").click()
    expect(page.get_by_label("Net worth $275.00", exact=True)).to_be_visible()
    expect(text(page, "$200.00 of $500.00 · 40%")).to_be_visible()
    button("Back to Finance tools").click()
    button("Forecast & budgets").click()
    expect(page.get_by_label("Projected balance -$45.00", exact=True)).to_be_visible()
    expect(text(page, "$45.00 projected over budget")).to_be_visible()
    assert not requests, requests
    assert not errors, errors
    context.close()
    print("PASS account balances, emergency savings, cash shortfall, budgets, CSV files, encrypted backup and restored totals")


def check_career_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Career tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/career"]').filter(visible=True).click()

    button("Add objective").click()
    fill("Objective", "Move into cloud security")
    fill("Target role", "Security engineer")
    fill("Annual salary goal (USD)", "130000")
    button("Save objective").click()
    expect(text(page, "Target role · Security engineer")).to_be_visible()
    expect(text(page, "$130,000.00 USD / year")).to_be_visible()

    button("Add certification").click()
    fill("Certification name", "Security+")
    button("Exam scheduled").click()
    button("Save certification").click()
    expect(text(page, "Enter an exam date for a scheduled certification.")).to_be_visible()
    fill("Exam date", "2027-02-08")
    fill("Next study action", "Take a timed practice test")
    button("Save certification").click()
    expect(text(page, "Next exam · Feb 8, 2027")).to_be_visible()
    button("Add study action for Security+").click()
    page.get_by_label("Open Plan for Security+", exact=True).click()
    expect(text(page, "Take a timed practice test")).to_be_visible()
    expect(text(page, "Take a timed practice test")).to_have_count(1)

    page.goto(BASE + "/career")
    expect(text(page, "Move into cloud security")).to_be_visible()
    expect(text(page, "Take a timed practice test")).to_be_visible()
    expect(page.get_by_label("Open Plan for Security+", exact=True)).to_be_visible()
    button("Edit certification Security+").click()
    button("Earned").click()
    button("Save certification").click()
    expect(text(page, "Earned")).to_be_visible()
    expect(text(page, "Next exam · Feb 8, 2027")).to_have_count(0)

    page.goto(BASE + "/data")
    with page.expect_download() as download:
        button("Export backup").click()
    backup = json.loads(Path(download.value.path()).read_text())
    assert backup["state"]["career"]["objectives"][0]["salaryCents"] == 13000000
    certificate = backup["state"]["career"]["certifications"][0]
    assert certificate["status"] == "earned"
    assert certificate["examDate"] == "2027-02-08"
    assert any(task["id"] == certificate["studyTaskId"] for task in backup["state"]["tasks"])
    assert not requests, requests
    context.close()
    print("PASS Career objectives, salary goals, certifications, linked study actions and planner backup")


def check_job_applications(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.install(time=datetime(2026, 12, 2, 14, 30, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Job tracker tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/career"]').filter(visible=True).click()
    page.locator('a[href="/job-applications"]').filter(visible=True).click()

    button("Add application").click()
    fill("Company", "Nimbus")
    fill("Role", "Platform Engineer")
    fill("Application link", "javascript:alert(1)")
    button("Applied").click()
    button("Save application").click()
    expect(text(page, "Enter a full link starting with https:// or http://.")).to_be_visible()
    fill("Application link", "https://example.com/jobs/1")
    button("Save application").click()
    expect(text(page, "Applied")).to_be_visible()
    expect(page.get_by_role("link", name="Open application link")).to_be_visible()

    button("Schedule interview").click()
    fill("Start time", "9:00 AM")
    page.get_by_label("Scheduled task reminder", exact=True).get_by_role("button", name="10 min before", exact=True).click()
    button("Save schedule").click()
    expect(text(page, "Dec 2, 2026 · 9:00 AM")).to_be_visible()
    expect(page.get_by_role("heading", name="Next interview", exact=True)).to_be_visible()

    button("Schedule follow-up").click()
    field = page.get_by_label("Scheduled date", exact=True)
    field.click()
    field.press("Control+a")
    page.keyboard.insert_text("2026-12-04")
    expect(field).to_have_value("2026-12-04")
    fill("Start time", "1:00 PM")
    button("Save schedule").click()
    expect(text(page, "Dec 4, 2026 · 1:00 PM")).to_be_visible()
    page.get_by_role("link", name="Career", exact=True).click()
    expect(page.get_by_role("heading", name="Next interview", exact=True)).to_be_visible()
    expect(text(page, "Platform Engineer · Nimbus · Dec 2, 2026 at 9:00 AM")).to_be_visible()
    expect(page.get_by_role("link", name="View career event in Calendar", exact=True)).to_have_attribute(
        "href", re.compile(r"/plan/calendar\?"))
    page.goto(BASE + "/job-applications")

    page.get_by_label("View follow-up for Nimbus in Calendar", exact=True).click()
    expect(button("1:00 PM, Follow-up · Nimbus · Platform Engineer")).to_be_visible()
    page.get_by_role("button", name="Wednesday, December 2, 2026, 1 scheduled task", exact=True).click()
    button("9:00 AM, Interview · Nimbus · Platform Engineer").click()
    fill("Start time", "9:10 AM")
    button("Save schedule").click()
    expect(button("9:10 AM, Interview · Nimbus · Platform Engineer")).to_be_visible()

    page.goto(BASE + "/job-applications")
    expect(text(page, "Dec 2, 2026 · 9:10 AM")).to_be_visible()
    button("Edit application for Nimbus Platform Engineer").click()
    expect(page.get_by_label("Application link", exact=True)).to_have_value("https://example.com/jobs/1")
    button("Interviewing").click()
    button("Save application").click()
    expect(text(page, "Interviewing")).to_be_visible()

    page.clock.fast_forward(21 * 60 * 1000)
    expect(text(page, "Scheduled task reminder · Interview · Nimbus · Platform Engineer")).to_have_count(0)
    page.clock.fast_forward(10 * 60 * 1000)
    expect(text(page, "Scheduled task reminder · Interview · Nimbus · Platform Engineer")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS job application stages, URL validation, Calendar scheduling, rescheduling and reminder delivery")


def check_learning_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Learning tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.get_by_role("link", name="Learning", exact=True).click()
    expect(page).to_have_url(BASE + "/learning")

    button("Add study plan").click()
    fill("Study plan name", "SQL practice")
    button("Lab").click()
    button("In progress").click()
    fill("Learning goal", "Get comfortable with joins")
    fill("Target minutes (optional)", "120")
    fill("Next study action", "Practice a left join")
    button("Save study plan").click()
    expect(text(page, "Lab · In progress")).to_be_visible()

    button("Log session").click()
    fill("Minutes studied", "0")
    button("Save session").click()
    expect(text(page, "Enter a session length from 1 to 1,440 minutes.")).to_be_visible()
    fill("Minutes studied", "30")
    fill("Session notes", "Practiced inner joins")
    button("Save session").click()
    expect(text(page, "30 of 120 min logged · 1 session")).to_be_visible()
    expect(page.get_by_role("progressbar", name="Study time progress")).to_have_attribute("aria-valuenow", "25")

    button("Create study task").click()
    button("Add to Today").click()
    page.get_by_role("link", name="View on Today").click()
    expect(text(page, "Practice a left join")).to_have_count(1)
    page.get_by_role("checkbox", name="Complete Practice a left join", exact=True).click()

    page.goto(BASE + "/learning")
    expect(text(page, "Study action completed")).to_be_visible()
    expect(text(page, "Practiced inner joins")).to_be_visible()
    button("Edit study session on 2026-12-01 for SQL practice").click()
    fill("Minutes studied", "45")
    button("Save session").click()
    expect(text(page, "45 of 120 min logged · 1 session")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS learning plans, session progress, linked study task, Today and reload")


def check_reading_and_language(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        field = page.get_by_label(label, exact=True).filter(visible=True)
        field.fill(value)
        expect(field).to_have_value(value)

    page.get_by_placeholder("Your name").fill("Learning tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.goto(BASE + "/learning")

    button("Reading lists").click()
    button("Add reading item").click()
    fill("Title", "Field notes")
    fill("Reading list name", "Weekend reads")
    fill("Author (optional)", "A. Reader")
    fill("Total pages (optional)", "120")
    fill("Pages read", "121")
    button("Save reading item").click()
    expect(text(page, "Pages read can’t exceed the total pages.")).to_be_visible()
    fill("Pages read", "30")
    button("Reading").click()
    button("Save reading item").click()
    expect(text(page, "Weekend reads")).to_be_visible()
    expect(text(page, "A. Reader · Reading")).to_be_visible()
    expect(page.get_by_role("progressbar", name="Pages read progress")).to_have_attribute("aria-valuenow", "25")

    button("Log session").click()
    fill("Minutes read", "15")
    fill("Session notes", "Finished chapter two.")
    button("Save session").click()
    expect(text(page, "15 min logged · 1 session")).to_be_visible()
    button("Edit reading item Field notes").click()
    fill("Pages read", "120")
    button("Finished").click()
    button("Save reading item").click()
    expect(text(page, "1 of 1 finished")).to_be_visible()
    expect(text(page, "Finished chapter two.")).to_be_visible()

    button("Add item to Weekend reads").click()
    expect(page.get_by_label("Reading list name", exact=True)).to_have_value("Weekend reads")
    fill("Title", "Trail journal")
    button("Save reading item").click()
    expect(text(page, "1 of 2 finished")).to_be_visible()

    button("Add reading item").click()
    fill("Title", "Join patterns")
    fill("Reading list name", "Work reading")
    button("Save reading item").click()
    expect(text(page, "Work reading")).to_be_visible()
    expect(text(page, "Join patterns")).to_be_visible()

    button("Language goals").click()
    button("Add language goal").click()
    fill("Language", "Spanish")
    fill("Language goal", "Order lunch comfortably")
    button("In progress").click()
    fill("Target minutes (optional)", "60")
    fill("Next study action", "Practice ordering from a menu")
    button("Save language goal").click()
    expect(text(page, "Spanish · In progress")).to_be_visible()
    for practice, minutes in (("Speaking", "20"), ("Listening", "10")):
        button("Log session").click()
        fill("Minutes practiced", minutes)
        button(practice).click()
        button("Save session").click()
    expect(text(page, "30 of 60 min logged · 2 sessions")).to_be_visible()
    expect(text(page, "Listening 10 min · Speaking 20 min")).to_be_visible()
    expect(page.get_by_role("progressbar", name="Practice time progress")).to_have_attribute("aria-valuenow", "50")
    button("Create study task").click()
    button("Add to Today").click()
    page.get_by_role("link", name="View on Today").click()
    expect(text(page, "Practice ordering from a menu")).to_have_count(1)

    page.goto(BASE + "/learning")
    button("Language goals").click()
    expect(text(page, "Listening 10 min · Speaking 20 min")).to_be_visible()
    button("Reading lists").click()
    expect(text(page, "120 of 120 pages read")).to_be_visible()
    expect(text(page, "Work reading")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS reading lists, page validation and completion, language practice, Today tasks and reload")


def check_business_portfolio(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    requests = guard_network(context)
    page = context.new_page()
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Portfolio tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.evaluate("""key => {
      const doc = JSON.parse(localStorage.getItem(key));
      doc.state.projects = [{ id: 'p-studio', name: 'Studio launch', description: '', area: 'Product', status: 'active', progress: 0 }];
      doc.state.tasks = [
        { id: 'ship', title: 'Ship onboarding', area: 'Product', projectId: 'p-studio', goalId: null, done: false, today: false, order: 1 },
        { id: 'backups', title: 'Verify backups', area: 'Product', projectId: null, goalId: null, done: false, today: false, order: 2 }
      ];
      localStorage.setItem(key, JSON.stringify(doc));
    }""", PLANNER_KEY)
    page.reload()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/portfolio"]').filter(visible=True).click()

    button("Set limits").click()
    fill("Weekly time limit (minutes)", "240")
    fill("Concurrent commitment limit", "1")
    button("Save limits").click()
    button("Add venture or product").click()
    fill("Name", "Studio tools")
    button("Software product").click()
    fill("Weekly allocation (minutes)", "180")
    fill("Maintenance responsibilities", "Rotate the backup keys")
    button("Link projects and tasks (0)").click()
    page.get_by_role("checkbox", name="Project Studio launch", exact=True).click()
    page.get_by_role("checkbox", name="Task Verify backups", exact=True).click()
    button("Save entry").click()
    expect(text(page, "3 hr of 4 hr reserved per week")).to_be_visible()
    expect(text(page, "Software product · Active")).to_be_visible()
    expect(page.get_by_role("link", name="Studio launch", exact=True)).to_be_visible()
    expect(button("Open linked task Ship onboarding")).to_be_visible()
    expect(button("Open linked task Verify backups")).to_be_visible()
    expect(text(page, "Rotate the backup keys")).to_be_visible()

    button("Add venture or product").click()
    fill("Name", "Analytics studio")
    fill("Weekly allocation (minutes)", "90")
    button("Save entry").click()
    expect(text(page, "This would exceed your weekly portfolio time limit.")).to_be_visible()
    fill("Weekly allocation (minutes)", "30")
    button("Save entry").click()
    expect(text(page, "This would exceed your concurrent commitment limit.")).to_be_visible()
    button("Save as an idea instead").click()
    expect(page.get_by_placeholder("Name it. Do not build it yet.")).to_have_value("Analytics studio")
    button("Quarantine it").click()
    page.get_by_role("link", name="Review business ideas").click()
    expect(text(page, "Analytics studio")).to_be_visible()
    page.goto(BASE + "/portfolio")
    expect(text(page, "3 hr of 4 hr reserved per week")).to_be_visible()
    expect(button("Edit portfolio entry Analytics studio")).to_have_count(0)
    button("Edit portfolio entry Studio tools").click()
    button("Paused").click()
    button("Save entry").click()
    expect(text(page, "0 min of 4 hr reserved per week")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS portfolio links, weekly and concurrent limits, draft quarantine and released capacity")


def check_milestones(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def set_date(value):
        field = page.get_by_label("Target date", exact=True)
        field.click()
        field.press("Control+a")
        page.keyboard.insert_text(value)
        expect(field).to_have_value(value)

    page.get_by_placeholder("Your name").fill("Milestone tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.evaluate("""key => {
      const doc = JSON.parse(localStorage.getItem(key));
      doc.state.career.certifications = [{
        id: 'cert', name: 'Security+', status: 'studying', examDate: null, nextStudyAction: '', studyTaskId: null
      }];
      doc.state.projects = [{ id: 'release', name: 'Studio release', status: 'active', progress: 0, description: '', area: 'Product' }];
      doc.state.tasks = [{ id: 'study', title: 'Complete practice test', area: 'Career',
        projectId: null, goalId: null, done: false, today: false, order: 1 }];
      localStorage.setItem(key, JSON.stringify(doc));
    }""", PLANNER_KEY)
    page.goto(BASE + "/career")
    page.get_by_role("link", name="Milestones for Security+", exact=True).click()
    button("Add milestone").click()
    page.get_by_label("Milestone name", exact=True).fill("Ready for exam")
    expect(button("Security+")).to_be_visible()
    set_date("2026-12-04")
    button("Link tasks (0)").click()
    page.get_by_role("checkbox", name="Task Complete practice test", exact=True).click()
    button("Save milestone").click()
    expect(text(page, "Due next")).to_be_visible()
    expect(text(page, "0 of 1 tasks complete")).to_be_visible()
    expect(text(page, "Security+ · Target Dec 4, 2026")).to_be_visible()

    page.get_by_role("link", name="All milestones", exact=True).click()
    button("Add milestone").click()
    page.get_by_label("Milestone name", exact=True).fill("Release approved")
    button("Project").click()
    button("Studio release").click()
    set_date("2026-11-30")
    button("Save milestone").click()
    expect(text(page, "Overdue")).to_be_visible()
    expect(text(page, "Studio release · Target Nov 30, 2026")).to_be_visible()

    page.get_by_role("checkbox", name="Complete practice test", exact=True).click()
    button("Completed").click()
    expect(text(page, "1 of 1 tasks complete")).to_be_visible()
    expect(text(page, "Release approved")).to_have_count(0)
    page.reload()
    expect(text(page, "1 of 1 tasks complete")).to_be_visible()
    button("Mark milestone complete").click()
    button("Completed").click()
    expect(text(page, "Release approved")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS scoped milestones, overdue and due-next dates, linked task progress and completed history")


def check_fitness_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Fitness tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/fitness"]').filter(visible=True).click()
    button("Add routine").click()
    fill("Routine name", "Strength A")
    fill("Exercises (one per line)", "Squat\nRow")
    fill("Weekly workout goal", "2")
    fill("Planned duration (minutes)", "45")
    button("Save routine").click()
    expect(text(page, "0 of 2 workouts this week")).to_be_visible()

    button("Schedule workout").click()
    fill("Start time", "6:00 PM")
    button("Weekly").click()
    page.get_by_label("Scheduled task reminder", exact=True).get_by_role("button", name="10 min before", exact=True).click()
    button("Save schedule").click()
    expect(page.get_by_role("heading", name="Next workout", exact=True)).to_be_visible()
    expect(text(page, "Strength A · Dec 1, 2026 at 6:00 PM")).to_be_visible()
    page.get_by_role("link", name="View in Calendar", exact=True).click()
    expect(button("6:00 PM, Workout · Strength A")).to_be_visible()
    page.goto(BASE + "/fitness")

    button("Log scheduled workout").click()
    expect(page.get_by_label("Exercise 1", exact=True)).to_have_value("Squat")
    expect(page.get_by_label("Exercise 2", exact=True)).to_have_value("Row")
    fill("Reps 1", "8")
    fill("Weight 1 (optional)", "65.5")
    fill("Reps 2", "10")
    button("Add set").click()
    fill("Reps 3", "9")
    fill("Weight 3 (optional)", "25")
    button("Save workout").click()
    expect(text(page, "Squat · 8 reps · 65.5 lb")).to_be_visible()
    expect(text(page, "Row · 10 reps")).to_be_visible()
    expect(text(page, "Row · 9 reps · 25 lb")).to_be_visible()
    button("Routines").click()
    expect(text(page, "1 of 2 workouts this week")).to_be_visible()
    expect(text(page, "1 workout day in the past 4 weeks")).to_be_visible()
    expect(text(page, "Dec 8, 2026 · 6:00 PM")).to_be_visible()

    button("Body weight").click()
    button("Log body weight").click()
    fill("Body weight", "78.4")
    button("kg").click()
    button("Save weigh-in").click()
    expect(text(page, "78.4 kg")).to_be_visible()
    page.reload()
    button("Body weight").click()
    expect(text(page, "78.4 kg")).to_be_visible()
    button("Workout history").click()
    expect(text(page, "Squat · 8 reps · 65.5 lb")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS Fitness routines, Calendar scheduling, sets, weekly goal, recurrence, body weight and reload")


def check_nutrition_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Nutrition tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/nutrition"]').filter(visible=True).click()
    button("Set targets").click()
    fill("Calories (kcal)", "2100")
    fill("Protein (g)", "120")
    button("Save targets").click()
    expect(text(page, "2100 kcal target")).to_be_visible()

    button("Add meal").click()
    fill("Meal name", "Vegetable rice bowl")
    fill("Ingredients (one per line)", "Brown rice\nBell pepper")
    button("Nutrition estimates (optional)").click()
    fill("Calories (kcal)", "500")
    fill("Protein (g)", "22")
    button("Save meal").click()
    expect(text(page, "500 / 2100 kcal")).to_be_visible()
    expect(text(page, "22 / 120 g")).to_be_visible()

    button("Wednesday, December 2, 2026").click()
    expect(text(page, "No meals planned for this day.")).to_be_visible()
    button("Add meal").click()
    fill("Meal name", "Chicken bowl")
    button("Lunch").click()
    fill("Ingredients (one per line)", " brown  rice \nChicken")
    button("Save meal").click()
    expect(text(page, "Chicken bowl")).to_be_visible()
    button("Groceries").click()
    rice = page.get_by_role("checkbox", name="Brown rice", exact=True)
    expect(rice).to_have_count(1)
    expect(text(page, "In 2 meals")).to_be_visible()
    rice.click()
    expect(rice).to_have_attribute("aria-checked", "true")
    expect(text(page, "1 of 3 checked")).to_be_visible()
    button("Next meal week").click()
    expect(text(page, "Add ingredients to this week’s meals to build your grocery list.")).to_be_visible()
    button("This week").click()
    expect(rice).to_have_attribute("aria-checked", "true")

    page.reload()
    expect(text(page, "500 / 2100 kcal")).to_be_visible()
    button("Groceries").click()
    expect(rice).to_have_attribute("aria-checked", "true")
    assert not requests, requests
    context.close()
    print("PASS Nutrition targets, weekly meals, deduplicated groceries, checkoffs and reload")


def check_faith_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    page.get_by_placeholder("Your name").fill("Faith tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.locator('a[href="/faith"]').filter(visible=True).click()

    button("Add reading plan").click()
    fill("Reading plan name", "Gospel of John")
    fill("Passages (one per line)", "John 1\nJohn 2")
    button("Save reading plan").click()
    page.get_by_role("checkbox", name="John 1", exact=True).click()
    expect(text(page, "1 of 2 passages read")).to_be_visible()
    button("Edit reading plan Gospel of John").click()
    fill("Passages (one per line)", "John 1\nJohn 2\nJohn 3")
    button("Save reading plan").click()
    expect(text(page, "1 of 3 passages read")).to_be_visible()

    button("Prayer").click()
    button("Add prayer").click()
    fill("Prayer request", "Family travel")
    fill("Prayer notes", "Remember the trip this week.")
    button("Save prayer").click()
    button("Mark prayed today").click()
    expect(text(page, "Prayed today")).to_be_visible()
    button("Mark answered").click()
    expect(text(page, "Answered")).to_be_visible()

    button("Study & practice").click()
    for kind, title in (("Scripture study", "Read the prologue"), ("Apologetics practice", "Practice explaining hope")):
        button("Add study entry").click()
        fill("Study topic", title)
        button(kind).click()
        fill("Reference or resource (optional)", "John 1")
        fill("Study notes", "Write a short reflection.")
        button("Save study entry").click()
        expect(text(page, title)).to_be_visible()

    button("Commitments").click()
    button("Add commitment").click()
    fill("Commitment name", "Sunday outline")
    fill("Time estimate (minutes)", "30")
    button("Add to Plan").click()
    expect(button("Edit Sermon preparation · Sunday outline")).to_be_visible()
    page.get_by_role("link", name="Open ministry plan", exact=True).click()
    expect(page.get_by_role("checkbox", name="Complete Sermon preparation · Sunday outline", exact=True)).to_be_visible()

    page.goto(BASE + "/faith")
    expect(text(page, "1 of 3 passages read")).to_be_visible()
    button("Commitments").click()
    button("Schedule").click()
    fill("Start time", "2:00 PM")
    button("Save schedule").click()
    expect(text(page, "Dec 1, 2026 · 2:00 PM")).to_be_visible()
    page.get_by_role("link", name="View in Calendar", exact=True).click()
    expect(button("2:00 PM, Sermon preparation · Sunday outline")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS Faith reading progress, prayer activity, study and practice logs, Plan and Calendar")


def check_personal_workspace(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 1, 17, tzinfo=timezone.utc))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def fill(label, value):
        field = page.get_by_label(label, exact=True).filter(visible=True)
        field.fill(value)
        expect(field).to_have_value(value)

    def add_item(kind, name, day=None, person=None):
        button("Add item").click()
        button(kind).click()
        fill("Name", name)
        if person:
            fill("Person (optional)", person)
        if day:
            button(day).click()
        button("Save item").click()
        expect(button("Edit " + name)).to_be_visible()

    page.get_by_placeholder("Your name").fill("Personal tester")
    button("Begin").click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()
    page.locator('a[href="/life"]').filter(visible=True).click()
    page.get_by_role("link", name="Personal", exact=True).click()
    add_item("Appointment", "Dental checkup", "Tomorrow")
    add_item("Important date", "Moving day", "Tomorrow")
    add_item("Relationship follow-up", "Call back", person="Alex")
    add_item("Responsibility", "Renew membership")
    add_item("Routine", "Kitchen reset", "Tomorrow")
    expect(text(page, "Relationship follow-up · Alex")).to_be_visible()
    expect(text(page, "Repeats weekly")).to_be_visible()

    page.get_by_role("link", name="View Moving day in Calendar", exact=True).click()
    expect(button("All day, Moving day")).to_be_visible()
    expect(button("All day, Dental checkup")).to_be_visible()

    page.goto(BASE + "/personal")
    button("Schedule Dental checkup").click()
    fill("Start time", "2:00 PM")
    button("Repeat and reminders").click()
    page.get_by_label("Scheduled task reminder", exact=True).get_by_role("button", name="10 min before", exact=True).click()
    button("Save schedule").click()
    expected_time = text(page, "Wed, Dec 2, 2026 · 2:00 PM")
    expect(expected_time).to_be_visible()
    page.get_by_role("link", name="View Dental checkup in Calendar", exact=True).click()
    expect(button("2:00 PM, Dental checkup")).to_be_visible()
    expect(button("All day, Dental checkup")).to_have_count(0)

    page.goto(BASE + "/today")
    reminders = text(page, "Reminders").locator("..")
    expect(text(reminders, "Dental checkup")).to_be_visible()
    expect(text(reminders, "Scheduled task reminder · Dec 2, 1:50 PM")).to_be_visible()

    page.goto(BASE + "/personal")
    button("Complete Kitchen reset").click()
    expect(button("Reopen Kitchen reset")).to_be_visible()
    expect(button("Complete Kitchen reset")).to_be_visible()
    expect(text(page, "Wed, Dec 9, 2026 · All day")).to_be_visible()

    button("Notes").click()
    button("Add note").click()
    fill("Note title", "Packing list")
    fill("Note", "Bring labels and tape.")
    button("Save note").click()
    expect(text(page, "Bring labels and tape.")).to_be_visible()
    page.reload()
    button("Notes").click()
    button("Edit note Packing list").click()
    fill("Note", "Bring labels, tape, and boxes.")
    button("Save note").click()
    expect(text(page, "Bring labels, tape, and boxes.")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS Personal categories, notes, date-only and timed Calendar items, reminders, and recurring routines")


def check_review_analytics(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 3, 21, tzinfo=timezone.utc))
    repeat = {"repeat": "weekly", "scheduleReminder": None, "deadlineReminder": None,
              "scheduleDay": None, "deadlineDay": 2, "nextId": None}
    tasks = [
        {"id": "writing", "title": "Write introduction", "done": True,
         "completedAt": "2026-12-02T20:00:00Z", "estimateMinutes": 30, "goalId": "report"},
        {"id": "follow-up", "title": "Send follow-up", "dueDate": "2026-12-01", "goalId": "report"},
        {"id": "repeat", "title": "Reset kitchen", "done": True, "dueDate": "2026-12-02",
         "completedAt": "2026-12-02T19:00:00Z", "automation": repeat},
        {"id": "past", "title": "Previous draft", "done": True, "completedAt": "2026-11-18T17:00:00Z"},
    ]
    for index, task in enumerate(tasks):
        for key, default in {"area": "Life", "projectId": None, "goalId": None, "today": False, "done": False, "order": index}.items():
            task.setdefault(key, default)
    document = {"revision": 1, "importedSources": [], "recovery": None, "state": {
        "user": {"name": "Review tester", "quarantineDays": 14, "onboarded": True, "dayKey": "2026-12-03"},
        "areas": ["Life"], "projects": [], "ideas": [], "tasks": tasks,
        "goals": [{"id": "report", "title": "Finish report", "note": "", "area": "Life", "projectId": None, "status": "active"}],
        "review": {"clearedInbox": False, "choseTomorrow": False, "archivedOne": False},
    }}
    payload = json.dumps(json.dumps(document))
    page.add_init_script(f"if (!localStorage.getItem('{PLANNER_KEY}')) localStorage.setItem('{PLANNER_KEY}', {payload})")
    page.goto(BASE + "/review")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    expect(text(page, "Weekly check-in")).to_be_visible()
    button("Analytics").click()
    expect(text(page, "2 tasks completed")).to_be_visible()
    expect(text(page, "1 commitment missed")).to_be_visible()
    expect(text(page, "Due Dec 1 · Still open · Life")).to_be_visible()
    expect(text(page, "1 of 1 repeat occurrences on time")).to_be_visible()
    expect(text(page, "Active · 1 of 2 steps complete · 1 completed in this range")).to_be_visible()
    expect(text(page, "30 min estimated")).to_be_visible()

    button("Last 30 days").click()
    expect(text(page, "3 tasks completed")).to_be_visible()
    button("Last 7 days").click()
    expect(text(page, "2 tasks completed")).to_be_visible()
    button("Log task time").click()
    expect(button("Log time for Previous draft")).to_have_count(0)
    button("Log time for Write introduction").click()
    minutes = page.get_by_label("Time spent (minutes)", exact=True)
    minutes.fill("2.5")
    button("Save time").click()
    expect(text(page, "Enter a positive whole number of minutes.")).to_be_visible()
    minutes.fill("25")
    button("Save time").click()
    expect(text(page, "25 min logged on tasks")).to_be_visible()
    expect(text(page, "30 min estimated")).to_have_count(0)
    page.reload()
    button("Analytics").click()
    expect(text(page, "25 min logged on tasks")).to_be_visible()
    button("Log task time").click()
    button("Log time for Write introduction").click()
    expect(minutes).to_have_value("25")
    minutes.fill("")
    button("Save time").click()
    expect(text(page, "30 min estimated")).to_be_visible()
    button("Weekly").click()
    expect(text(page, "Weekly check-in")).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS Review analytics ranges, task completion, missed commitments, routine consistency, goal progress, and saved time logs")


def check_saved_reviews(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 2, 15, tzinfo=timezone.utc))
    defaults = {"area": "Life", "projectId": None, "goalId": None, "today": True, "done": False}
    tasks = [
        dict(defaults, id="draft", order=1, title="Finish first draft", done=True, completedAt="2026-12-01T19:00:00Z"),
        dict(defaults, id="citations", order=2, title="Check citations"),
    ]
    document = {"revision": 1, "importedSources": [], "recovery": None, "state": {
        "user": {"name": "Review tester", "quarantineDays": 14, "onboarded": True, "dayKey": "2026-12-01"},
        "areas": ["Life"], "projects": [], "goals": [], "ideas": [], "tasks": tasks,
        "review": {"clearedInbox": False, "choseTomorrow": False, "archivedOne": False},
    }}
    payload = json.dumps(json.dumps(document))
    page.add_init_script(f"if (!localStorage.getItem('{PLANNER_KEY}')) localStorage.setItem('{PLANNER_KEY}', {payload})")
    page.goto(BASE + "/review")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def carry():
        return page.get_by_role("checkbox", name="Carry forward Check citations", exact=True).filter(visible=True)

    expect(text(page, "Weekly check-in")).to_be_visible()
    button("Daily").click()
    expect(button("Daily")).to_have_attribute("aria-selected", "true")
    expect(page.get_by_role("heading", name="What got done", exact=True)).to_be_visible()
    expect(button("Next day")).to_be_disabled()
    button("Previous day").click()
    expect(text(page, "Tue, Dec 1, 2026")).to_be_visible()
    expect(text(page, "Finish first draft")).to_be_visible()
    expect(text(page, "Check citations").first).to_be_visible()
    carry().click()
    expect(carry()).to_have_attribute("aria-checked", "true")
    page.get_by_label("Review notes", exact=True).fill("Double-check the sources.")
    button("Save daily review").click()
    expect(button("Update review")).to_be_visible()
    button("View saved review").click()
    expect(text(page, "Double-check the sources.")).to_be_visible()
    expect(text(page, "Carried forward")).to_be_visible()
    button("All reviews").click()
    expect(button("Daily review Tue, Dec 1, 2026")).to_be_visible()

    button("Daily").click()
    expect(text(page, "Life · From an earlier review")).to_be_visible()
    button("Weekly").click()
    expect(text(page, "Nov 30 – Dec 6, 2026")).to_be_visible()
    expect(text(page, "Finish first draft")).to_be_visible()
    carry().click()
    page.get_by_label("Review notes", exact=True).fill("Prepare the second draft.")
    button("Save weekly review").click()
    expect(button("Update review")).to_be_visible()

    page.goto(BASE + "/plan")
    page.get_by_role("checkbox", name="Complete Check citations", exact=True).click()
    page.goto(BASE + "/review")
    button("History").click()
    expect(button("Daily review Tue, Dec 1, 2026")).to_be_visible()
    button("Weekly review Nov 30 – Dec 6, 2026").click()
    expect(text(page, "Prepare the second draft.")).to_be_visible()
    expect(text(page, "Check citations")).to_have_count(2)
    assert not requests, requests
    context.close()
    print("PASS daily and weekly recaps, midnight rollover, carry-forward, and saved History snapshots")


def check_review_reminders(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.install(time=datetime(2026, 12, 2, 22, 59, 30, tzinfo=timezone.utc))
    page.goto(BASE)
    page.get_by_placeholder("Your name").fill("Reminder tester")
    page.get_by_role("button", name="Begin", exact=True).click()
    expect(text(page, "Nothing on Today yet.")).to_be_visible()

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    page.locator('a[href="/review"]').filter(visible=True).click()
    button("Review reminders").click()
    daily = page.get_by_role("switch", name="Daily review reminder", exact=True)
    weekly = page.get_by_role("switch", name="Weekly review reminder", exact=True)
    expect(daily).not_to_be_checked()
    expect(weekly).not_to_be_checked()
    daily.click()
    weekly.click()
    daily_time = page.get_by_label("Daily reminder time", exact=True)
    weekly_time = page.get_by_label("Weekly reminder time", exact=True)
    daily_time.fill("25:00")
    button("Save reminders").click()
    expect(text(page, "Enter a valid time for each enabled reminder, such as 8:00 PM or 20:00.")).to_be_visible()
    daily_time.fill("5:00 PM")
    weekly_time.fill("17:01")
    button("Wednesday").click()
    button("Save reminders").click()
    expect(daily).to_have_count(0)
    page.locator('a[href="/today"]').filter(visible=True).click()
    page.clock.fast_forward(30_000)
    expect(text(page, "Daily review reminder · Limiqo")).to_be_visible()

    page.goto(BASE + "/review")
    button("Review reminders").click()
    expect(daily).to_be_checked()
    expect(weekly).to_be_checked()
    expect(daily_time).to_have_value("17:00")
    expect(weekly_time).to_have_value("17:01")
    daily.click()
    button("Save reminders").click()
    expect(daily).to_have_count(0)
    page.clock.fast_forward(60_000)
    expect(text(page, "Weekly review reminder · Limiqo")).to_be_visible()
    button("Review reminders").click()
    expect(daily).not_to_be_checked()
    weekly.click()
    button("Save reminders").click()
    expect(weekly).to_have_count(0)
    page.clock.fast_forward(7 * 24 * 60 * 60 * 1000)
    expect(text(page, "Weekly review reminder · Limiqo")).to_have_count(0)
    expect(text(page, "Daily review reminder · Limiqo")).to_have_count(0)
    settings = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.reviewReminders")
    assert settings == {"daily": {"enabled": False, "time": "17:00"},
                        "weekly": {"enabled": False, "time": "17:01", "weekday": 4}}, settings
    assert not requests, requests
    context.close()
    print("PASS Review reminder opt-in, time validation, weekday scheduling, browser prompts, and turning reminders off")


def check_review_recommendations(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, locale="en-US", timezone_id="America/Chicago")
    requests = guard_network(context)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 5, 21, tzinfo=timezone.utc))

    def repeat(next_id=None):
        return {"repeat": "daily", "scheduleReminder": None, "deadlineReminder": None,
                "scheduleDay": 1, "deadlineDay": None, "nextId": next_id}

    tasks = [
        {"id": "first", "title": "Morning reading", "scheduledFor": "2026-11-30T09:00", "done": True,
         "completedAt": "2026-12-01T18:00:00Z", "automation": repeat("second")},
        {"id": "second", "title": "Morning reading", "scheduledFor": "2026-12-02T09:00", "done": True,
         "completedAt": "2026-12-03T18:00:00Z", "automation": repeat("third")},
        {"id": "third", "title": "Morning reading", "scheduledFor": "2026-12-04T09:00", "automation": repeat()},
        {"id": "overdue", "title": "Send forms", "dueDate": "2026-11-28"},
        {"id": "rolled", "title": "Sort files"},
        {"id": "old-goal", "title": "Plan garden beds", "goalId": "garden", "done": True, "completedAt": "2026-11-17T18:00:00Z"},
        {"id": "next-goal", "title": "Clear garden beds", "goalId": "garden"},
    ]
    for index, task in enumerate(tasks):
        for key, default in {"area": "Life", "projectId": None, "goalId": None, "today": False, "done": False, "order": index}.items():
            task.setdefault(key, default)
    document = {"revision": 1, "importedSources": [], "recovery": None, "state": {
        "user": {"name": "Review tester", "quarantineDays": 14, "onboarded": True, "dayKey": "2026-12-05"},
        "areas": ["Life"], "projects": [], "ideas": [], "tasks": tasks,
        "goals": [{"id": "garden", "title": "Restore the garden", "note": "", "area": "Life", "projectId": None, "status": "active"}],
        "review": {"clearedInbox": False, "choseTomorrow": False, "archivedOne": False},
        "reviewHistory": {"saved": [], "rollovers": [
            {"day": day, "tasks": [{"taskId": "rolled", "title": "Sort files", "area": "Life"}]}
            for day in ("2026-12-01", "2026-12-02")
        ]},
    }}
    payload = json.dumps(json.dumps(document))
    page.add_init_script(f"if (!localStorage.getItem('{PLANNER_KEY}')) localStorage.setItem('{PLANNER_KEY}', {payload})")
    page.goto(BASE + "/review")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    button("Recommendations").click()
    routine_reason = text(page, "3 occurrences of this routine slipped in the last 7 days.")
    overdue_reason = text(page, "This task is still open. It was due on Nov 28, 2026.")
    expect(routine_reason).to_be_visible()
    expect(overdue_reason).to_be_visible()
    expect(text(page, "This priority stayed unfinished on 2 days in the last 7 days.")).to_be_visible()
    expect(text(page, "No steps were completed in the last 14 days. The last recorded completion was Nov 17, 2026.")).to_be_visible()
    button("Set a new time for Morning reading").click()
    expect(page.get_by_label("Scheduled date", exact=True)).to_have_value("2026-12-05")
    page.get_by_label("Start time", exact=True).fill("6:00 PM")
    button("Save schedule").click()
    expect(routine_reason).to_have_count(0)
    saved = page.evaluate(f"JSON.parse(localStorage.getItem('{PLANNER_KEY}')).state.tasks")
    assert next(task["scheduledFor"] for task in saved if task["id"] == "third") == "2026-12-05T18:00"

    button("Edit task Send forms").click()
    button("Tomorrow").click()
    button("Save changes").click()
    expect(overdue_reason).to_have_count(0)
    page.get_by_role("link", name="Open Goals for Restore the garden", exact=True).click()
    expect(page).to_have_url(re.compile(r"/plan/goals\?area=Life$"))
    expect(text(page, "Goals · Life")).to_be_visible()
    expect(text(page, "Restore the garden").last).to_be_visible()
    assert not requests, requests
    context.close()
    print("PASS rule-based Review explanations and actions for routines, overdue tasks, carryovers, and goals")


def migrate_and_restore(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = guard_network(context)
    page = context.new_page()

    def expect_profile(name):
        page.get_by_role("button", name="Settings", exact=True).click()
        expect(page.get_by_role("textbox", name="Your name", exact=True)).to_have_value(name)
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
    expect_profile("Legacy profile")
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
    assert saved["user"]["name"] == "Legacy profile"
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
    page.goto(BASE + "/today")
    expect_profile("Restored profile")
    page.goto(BASE + "/data")
    page.get_by_role("button", name="Restore the planner from before the last import").click()
    page.get_by_role("button", name="Replace planner", exact=True).click()
    expect(text(page, "Planner restored.")).to_be_visible()
    page.goto(BASE + "/today")
    expect_profile("Legacy profile")
    assert not requests, requests
    context.close()
    print("PASS legacy import, durable receipt, JSON export, malformed restore and recovery copy")


def use_compact_phone(browser):
    context = browser.new_context(viewport={"width": 320, "height": 568}, has_touch=True, is_mobile=True)
    requests = guard_network(context)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(BASE)

    def button(label):
        return page.get_by_role("button", name=label, exact=True).filter(visible=True)

    def expect_tap_target(control):
        expect(control).to_be_in_viewport(ratio=1)
        bounds = control.bounding_box()
        assert bounds and bounds["width"] >= 44 and bounds["height"] >= 44, bounds

    name = page.get_by_role("textbox", name="Your name", exact=True)
    expect(page.get_by_role("heading", name="Save tasks and ideas.")).to_be_visible()
    expect_tap_target(name)
    expect_tap_target(button("Begin"))
    expect_tap_target(button("Bring over existing lists"))
    name.fill("Tester")
    button("Begin").tap()
    button("Add your first task").tap()
    capture = page.get_by_role("dialog", name="Quick capture", exact=True)
    title = capture.get_by_role("textbox", name="Task title", exact=True)
    expect(title).to_be_focused()
    page.set_viewport_size({"width": 320, "height": 375})
    title.fill("Send proposal")
    capture.get_by_role("button", name="Save task", exact=True).tap()
    capture.get_by_role("button", name="Add to Today", exact=True).tap()
    expect(capture).to_be_hidden()

    page.set_viewport_size({"width": 320, "height": 568})
    complete = page.get_by_role("checkbox", name="Complete Send proposal", exact=True)
    complete.scroll_into_view_if_needed()
    expect_tap_target(complete)
    expect_tap_target(button("Edit Send proposal on Today"))
    complete.tap()
    reopen = page.get_by_role("checkbox", name="Reopen Send proposal", exact=True)
    expect(reopen).to_be_checked()
    reopen.tap()
    expect(complete).not_to_be_checked()

    page.locator('a[href="/plan"]').filter(visible=True).tap()
    page.get_by_role("link", name="Calendar", exact=True).tap()
    button("Set time for Send proposal").tap()
    schedule = page.get_by_role("dialog", name="Set task time", exact=True)
    day = schedule.get_by_role("textbox", name="Scheduled date", exact=True)
    time = schedule.get_by_role("textbox", name="Start time", exact=True)
    valid_day = day.input_value()
    day.fill("tomorrow")
    time.fill("25:99")
    schedule.get_by_role("button", name="Repeat and reminders", exact=True).tap()
    page.set_viewport_size({"width": 320, "height": 375})
    schedule.evaluate("""dialog => {
        const text = [...dialog.querySelectorAll('[dir="auto"], input')].map(element => {
            const style = getComputedStyle(element);
            return [element, style.fontSize, style.lineHeight];
        });
        for (const [element, size, line] of text) {
            element.style.fontSize = 1.55 * parseFloat(size) + 'px';
            if (line.endsWith('px')) element.style.lineHeight = 1.55 * parseFloat(line) + 'px';
        }
    }""")
    save = schedule.get_by_role("button", name="Save schedule", exact=True)
    save.tap()
    expect(day).to_be_focused()
    expect(day).to_be_in_viewport()
    expect(text(schedule, "Enter a valid date in YYYY-MM-DD format.")).to_be_in_viewport()
    expect(day).to_have_attribute("aria-invalid", "true")
    day.fill(valid_day)
    save.tap()
    expect(time).to_be_focused()
    expect(time).to_be_in_viewport()
    expect(text(schedule, "Enter a time like 2:00 PM or 14:00.")).to_be_in_viewport()
    expect(time).to_have_attribute("aria-invalid", "true")
    time.fill("2:00 PM")
    save.tap()
    expect(schedule).to_be_hidden()
    expect(button("2:00 PM, Send proposal")).to_be_visible()
    assert not requests and not errors, (requests, errors)
    context.close()
    print("PASS compact touch onboarding, named Today controls, short Capture, and Calendar error focus at 155% text")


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
        confirmation = text(page, "Saved to Up next.")
        expect(confirmation).to_be_visible()
        return confirmation.locator("..")

    page.get_by_placeholder("Your name").fill("Tester")
    button("Begin").click()
    button("Add your first task").click()
    capture_sheet = page.get_by_role("dialog")
    title = capture_sheet.get_by_role("textbox", name="Task title", exact=True)
    expect(title).to_be_focused()
    workspace = capture_sheet.get_by_role("button", name="Workspace: Life", exact=True)
    expect(workspace).to_have_attribute("aria-expanded", "false")
    workspace.click()
    capture_sheet.get_by_role("button", name="Career", exact=True).click()
    expect(capture_sheet.get_by_role("button", name="Workspace: Career", exact=True)).to_be_visible()
    expect(title).to_be_focused()
    expect(capture_sheet.get_by_role("textbox", name="Due date", exact=True)).to_have_count(0)
    capture_sheet.get_by_role("button", name="Add due date or estimate", exact=True).click()
    expect(capture_sheet.get_by_role("textbox", name="Due date", exact=True)).to_be_visible()
    capture_sheet.get_by_role("button", name="Hide timing", exact=True).click()
    expect(capture_sheet.get_by_role("textbox", name="Due date", exact=True)).to_have_count(0)
    first = save_task("First task")
    first.get_by_role("button", name="Add to Today", exact=True).click()
    expect(text(page, "2 slots open")).to_be_visible()

    page.locator('a[href="/capture"]').filter(visible=True).click()
    expect(page.get_by_role("textbox", name="Task title", exact=True)).to_be_focused()
    for title in ["Second task", "Third task"]:
        confirmation = save_task(title)
        confirmation.get_by_role("button", name="Add to Today", exact=True).click()
        expect(text(page, "Added to Today.")).to_be_visible()
    fourth = save_task("Fourth task")
    fourth.get_by_role("button", name="Swap onto Today", exact=True).click()
    fourth.get_by_role("button", name="First task", exact=True).click()
    expect(fourth).to_have_count(0)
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
    expect(text(page, "This change couldn’t be saved. Try the action again. Your saved lists are still available.")).to_be_visible()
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
    use_compact_phone(browser)
    set_task_timing(browser)
    schedule_a_task(browser)
    surface_scheduled_priorities(browser)
    check_phase3_planning(browser)
    check_encrypted_finance(browser)
    check_recurring_finance(browser)
    check_finance_forecast_and_recovery(browser)
    compare_debt_payoff(browser)
    check_career_workspace(browser)
    check_job_applications(browser)
    check_learning_workspace(browser)
    check_reading_and_language(browser)
    check_business_portfolio(browser)
    check_milestones(browser)
    check_fitness_workspace(browser)
    check_nutrition_workspace(browser)
    check_faith_workspace(browser)
    check_personal_workspace(browser)
    check_review_analytics(browser)
    check_saved_reviews(browser)
    check_review_reminders(browser)
    check_review_recommendations(browser)
    migrate_and_restore(browser)
    retry_failed_write(browser)
    preserve_unreadable_storage(browser)
    browser.close()
