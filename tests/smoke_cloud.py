"""Check read-only, paginated legacy import against a fake Supabase account."""

import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1].rstrip("/")
CLOUD = "https://limiqo.test"
USER = "00000000-0000-4000-8000-000000000001"
PROFILE = {
    "name": "Cloud profile", "quarantine_days": 14, "onboarded": True,
    "review_cleared_inbox": False, "review_chose_tomorrow": False, "review_archived_one": False,
    "updated_at": "2026-01-01T00:00:00Z",
}
ROWS = {
    "profiles": [{"id": USER, **PROFILE}],
    "areas": [{"id": "area-life", "name": "Life"}],
    "projects": [
        {"id": "p-1", "name": "First cloud project", "description": "", "area": "Life", "status": "active"},
        {"id": "p-2", "name": "Second cloud project", "description": "", "area": "Life", "status": "paused"},
    ],
    "goals": [],
    "ideas": [],
    "tasks": [
        {
            "id": "t-1", "title": "Old cloud step", "project_id": "p-1", "goal_id": None,
            "area": "Life", "done": False, "today": True, "sort_order": 1,
        },
    ],
}
CORS = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-expose-headers": "content-range",
}


def smoke(browser):
    context = browser.new_context(viewport={"width": 430, "height": 900})
    requests = []
    violations = []
    fail_second_page = True

    def cloud_route(route):
        parsed = urlsplit(route.request.url)
        query = parse_qs(parsed.query)
        method = route.request.method
        requests.append((method, parsed.path, query))
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=CORS)
        if method == "POST" and parsed.path == "/auth/v1/token":
            return route.fulfill(headers=CORS, json={
                "access_token": "mock-access-token", "refresh_token": "mock-refresh-token",
                "expires_in": 3600, "token_type": "bearer",
                "user": {
                    "id": USER, "aud": "authenticated", "role": "authenticated",
                    "email": "test@example.test", "app_metadata": {}, "user_metadata": {},
                    "created_at": "2026-01-01T00:00:00Z",
                },
            })
        table = parsed.path.rsplit("/", 1)[-1]
        if method != "GET" or not parsed.path.startswith("/rest/v1/") or table not in ROWS:
            violations.append((method, parsed.path))
            return route.fulfill(status=405, headers=CORS, json={"message": "Unexpected mock request"})
        if query.get("id" if table == "profiles" else "user_id") != [f"eq.{USER}"]:
            violations.append((table, query))
            return route.fulfill(status=403, headers=CORS, json={"message": "Owner filter required"})
        if table == "profiles":
            return route.fulfill(headers=CORS, json=ROWS[table])
        # A smaller server cap forces the importer to follow the exact count.
        offset = int(query.get("offset", ["0"])[0])
        if table == "projects" and offset == 1 and fail_second_page:
            return route.fulfill(status=500, headers=CORS, json={"message": "synthetic partial read"})
        total = len(ROWS[table])
        content_range = f"{offset}-{offset}/{total}" if offset < total else f"*/{total}"
        return route.fulfill(headers={**CORS, "content-range": content_range}, json=ROWS[table][offset:offset + 1])

    context.route(CLOUD + "/**", cloud_route)
    page = context.new_page()
    page.goto(BASE)
    expect(page.get_by_role("button", name="Begin", exact=True)).to_be_visible()
    assert requests == []
    page.get_by_role("button", name="Bring over existing lists").click()
    assert requests == []

    def sign_in():
        page.get_by_label("Account email").fill("test@example.test")
        page.get_by_label("Account password").fill("test-password")
        page.get_by_role("button", name="Preview cloud lists", exact=True).click()

    page.get_by_role("button", name="Read old cloud lists").click()
    sign_in()
    expect(page.get_by_text("Couldn’t read cloud projects.", exact=True)).to_be_visible()
    assert page.evaluate("localStorage.getItem('limiqo.planner.web.v1')") is None

    fail_second_page = False
    sign_in()
    expect(page.get_by_text("2 projects · 0 goals · 1 steps · 0 ideas", exact=True)).to_be_visible()
    page.get_by_role("button", name="Import lists", exact=True).click()
    expect(page.get_by_text("Old cloud step", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Complete task", exact=True)).to_have_count(0)
    expected = {("GET", "/rest/v1/projects", offset) for offset in ("0", "1")}
    seen = {(method, path, query.get("offset", ["0"])[0]) for method, path, query in requests}
    assert expected <= seen
    assert not violations, violations
    assert not page.evaluate("Object.keys(localStorage).some((key) => key.includes('auth-token'))")
    context.close()
    print("PASS paginated cloud import, failed-read retry, and zero remote planner writes")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-proxy-server"])
    smoke(browser)
    browser.close()
