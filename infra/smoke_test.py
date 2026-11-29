"""Post-deploy live smoke test for DuoGooses (frontend Nginx proxy + Flask API + Postgres + Redis).

Usage:
    python infra/smoke_test.py http://localhost:3080
"""

from __future__ import annotations

import http.cookiejar
import json
import sys
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3080").rstrip("/")


def request_json(
    method: str,
    path: str,
    body: dict | None = None,
    headers: dict[str, str] | None = None,
    opener: urllib.request.OpenerDirector | None = None,
) -> tuple[int, dict[str, str], dict]:
    hdrs = {"Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=hdrs, method=method)
    op = opener or urllib.request.build_opener()
    with op.open(req, timeout=15) as resp:
        raw = resp.read().decode("utf-8")
        return resp.status, dict(resp.headers), json.loads(raw) if raw else {}


def main() -> None:
    # 1. Static SPA, PWA manifest, SW, health, ready, OpenAPI, security headers
    for path in (
        "/",
        "/healthz",
        "/manifest.webmanifest",
        "/sw.js",
        "/api/v1/health",
        "/api/v1/ready",
        "/api/v1/openapi.json",
    ):
        with urllib.request.urlopen(f"{BASE}{path}", timeout=10) as resp:
            assert resp.status == 200, f"Expected 200 for {path}, got {resp.status}"
            if path == "/":
                assert resp.headers.get("X-Content-Type-Options") == "nosniff"
                assert resp.headers.get("X-Frame-Options") == "DENY"
            if path == "/api/v1/ready":
                ready = json.loads(resp.read().decode("utf-8"))
                assert ready["status"] == "ready", ready
                assert ready["checks"]["database"] == "ok", ready
                assert ready["checks"]["redis"] == "ok", ready
    print("[PASS] 1. SPA, PWA manifest/SW, security headers, health, ready (DB+Redis), OpenAPI")

    # 2. Student login + HttpOnly cookie refresh with CSRF + catalog + lesson session + no answer_key
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    st, _, login = request_json(
        "POST",
        "/api/v1/auth/login",
        {"email": "aluno@duogooses.edu.br", "password": "AlunoDemo123!"},
        opener=opener,
    )
    assert st == 200
    csrf = login["csrf_token"]

    st, _, refreshed = request_json(
        "POST",
        "/api/v1/auth/refresh",
        {},
        headers={"X-CSRF-Token": csrf},
        opener=opener,
    )
    assert st == 200
    h_student = {"Authorization": f"Bearer {refreshed['access_token']}"}

    st, _, subjects = request_json("GET", "/api/v1/subjects", headers=h_student, opener=opener)
    assert st == 200 and len(subjects["items"]) >= 1
    sid = subjects["items"][0]["id"]

    st, _, tree = request_json("GET", f"/api/v1/subjects/{sid}", headers=h_student, opener=opener)
    assert st == 200 and len(tree["units"]) >= 1
    lesson_id = tree["units"][0]["learning_paths"][0]["modules"][0]["lessons"][0]["id"]

    st, _, sess = request_json(
        "POST",
        "/api/v1/lesson-sessions",
        {"lesson_id": lesson_id},
        headers=h_student,
        opener=opener,
    )
    assert st in (200, 201)
    assert "answer_key" not in json.dumps(sess["lesson"])
    assert len(sess["lesson"]["activities"]) >= 5

    st, _, gami = request_json("GET", "/api/v1/gamification/me", headers=h_student, opener=opener)
    assert st == 200 and "level" in gami and "streak" in gami

    st, _, bundle = request_json(
        "GET", f"/api/v1/lessons/{lesson_id}/offline-bundle", headers=h_student, opener=opener
    )
    assert st == 200 and "answer_key" not in json.dumps(bundle)
    print("[PASS] 2. Student login, cookie+CSRF refresh, catalog, lesson session, offline bundle")

    # 3. Admin Content Builder, Teacher Analytics & Organizations
    st, _, admin = request_json(
        "POST",
        "/api/v1/auth/login",
        {"email": "admin@duogooses.edu.br", "password": "AdminDemo123!"},
    )
    assert st == 200
    h_admin = {"Authorization": f"Bearer {admin['access_token']}"}

    st, _, b_subjs = request_json("GET", "/api/v1/builder/subjects", headers=h_admin)
    assert st == 200 and len(b_subjs["items"]) >= 1
    st, _, analytics = request_json("GET", "/api/v1/analytics/overview", headers=h_admin)
    assert st == 200 and analytics["kpis"]["subjects_count"] >= 1
    st, _, orgs = request_json("GET", "/api/v1/organizations", headers=h_admin)
    assert st == 200 and len(orgs["items"]) >= 1
    print("[PASS] 3. Admin Content Builder, Teacher Analytics, Multi-Tenant Organizations")
    print("ALL LIVE STACK SMOKE TESTS PASSED!")


if __name__ == "__main__":
    main()
