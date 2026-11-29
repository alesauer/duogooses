from __future__ import annotations


def _bootstrap_published_lesson(client, h_admin, org_id=None):
    subj = client.post(
        "/api/v1/builder/subjects",
        headers=h_admin,
        json={"title": "Disciplina Sync/AI", "organization_id": org_id},
    ).get_json()
    unit = client.post(
        f"/api/v1/builder/subjects/{subj['id']}/units",
        headers=h_admin,
        json={"title": "U1"},
    ).get_json()
    path = client.post(
        f"/api/v1/builder/units/{unit['id']}/learning-paths",
        headers=h_admin,
        json={"title": "P1"},
    ).get_json()
    mod = client.post(
        f"/api/v1/builder/learning-paths/{path['id']}/modules",
        headers=h_admin,
        json={"title": "M1"},
    ).get_json()
    lesson = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=h_admin,
        json={"title": "Lição Offline", "objective": "Validar sincronização"},
    ).get_json()
    client.post(
        f"/api/v1/builder/lessons/{lesson['id']}/activities",
        headers=h_admin,
        json={
            "activity_type": "true_false",
            "difficulty": "easy",
            "prompt": "Avalie:",
            "content_payload": {"statement": "O servidor é a autoridade final para XP."},
            "answer_key": {"correct": True},
            "explanation": "Regras críticas nunca são confiadas ao frontend.",
        },
    )
    client.post(f"/api/v1/content/lesson/{lesson['id']}/publish", headers=h_admin)
    client.post(f"/api/v1/content/subject/{subj['id']}/publish", headers=h_admin)
    return subj, lesson


def test_offline_bundle_and_idempotent_sync_with_version_conflict(client, auth_helpers):
    """Critical Case #5 & RNF-053: Idempotent offline sync preserving answers across versions."""
    admin = auth_helpers.register("admin.sync@uni.edu.br")
    student = auth_helpers.register("aluno.sync@uni.edu.br")
    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_student = auth_helpers.auth_headers(student["access_token"])

    _subj, lesson = _bootstrap_published_lesson(client, h_admin)

    # Download explicit offline bundle -> MUST NOT contain answer_key
    bundle_resp = client.get(f"/api/v1/lessons/{lesson['id']}/offline-bundle", headers=h_student)
    assert bundle_resp.status_code == 200
    bundle = bundle_resp.get_json()
    av_v1_id = bundle["lesson"]["activities"][0]["activity_version_id"]
    assert "answer_key" not in str(bundle)

    # While student is offline, admin republishes lesson as v2!
    client.patch(
        f"/api/v1/builder/lessons/{lesson['id']}",
        headers=h_admin,
        json={"title": "Lição Offline v2"},
    )
    assert (
        client.post(f"/api/v1/content/lesson/{lesson['id']}/publish", headers=h_admin).status_code
        == 200
    )

    # Student reconnects and sends offline batch referencing v1
    batch_payload = {
        "events": [
            {
                "client_event_id": "offline-evt-001",
                "event_type": "attempt",
                "activity_version_id": av_v1_id,
                "submitted_answer": {"value": True},
            }
        ]
    }
    sync1 = client.post("/api/v1/sync/batch", headers=h_student, json=batch_payload)
    assert sync1.status_code == 200
    s1 = sync1.get_json()
    # Preserved answer without data loss AND flagged version conflict!
    assert s1["summary"]["conflicts"] == 1
    assert s1["results"][0]["status"] == "conflict"
    assert s1["results"][0]["result"]["is_correct"] is True
    xp_after_first = s1["gamification"]["total_xp"]
    assert xp_after_first > 0

    # Critical Case #5: Replaying exact same offline batch MUST NOT duplicate XP!
    sync2 = client.post("/api/v1/sync/batch", headers=h_student, json=batch_payload)
    assert sync2.status_code == 200
    s2 = sync2.get_json()
    assert s2["summary"]["duplicates"] == 1
    assert s2["results"][0]["status"] == "duplicate"
    assert s2["gamification"]["total_xp"] == xp_after_first


def test_ai_isolation_usage_accounting_and_draft_review_guard(client, auth_helpers):
    """RF-073/074/075: AI usage logged, no cross-student access, AI drafts require review."""
    admin = auth_helpers.register("admin.ai@uni.edu.br")
    s1 = auth_helpers.register("s1.ai@uni.edu.br")
    s2 = auth_helpers.register("s2.ai@uni.edu.br")
    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_s1 = auth_helpers.auth_headers(s1["access_token"])
    h_s2 = auth_helpers.auth_headers(s2["access_token"])

    _subj, lesson = _bootstrap_published_lesson(client, h_admin)
    sess = client.post(
        "/api/v1/lesson-sessions", headers=h_s1, json={"lesson_id": lesson["id"]}
    ).get_json()
    av_id = sess["lesson"]["activities"][0]["activity_version_id"]
    att = client.post(
        "/api/v1/attempts",
        headers=h_s1,
        json={
            "activity_version_id": av_id,
            "lesson_session_id": sess["session"]["id"],
            "submitted_answer": {"value": False},
            "client_event_id": "ai-att-1",
        },
    ).get_json()

    # Student 1 can request AI error explanation for their OWN attempt
    exp = client.post(
        "/api/v1/ai/explain-error",
        headers=h_s1,
        json={"attempt_id": att["attempt_id"], "student_question": "Por que está incorreto?"},
    )
    assert exp.status_code == 200
    assert exp.get_json()["provider_mode"] == "local_grounded"

    # RF-074: Student 2 CANNOT request AI explanation on Student 1's attempt!
    other = client.post(
        "/api/v1/ai/explain-error",
        headers=h_s2,
        json={"attempt_id": att["attempt_id"]},
    )
    assert other.status_code == 404

    # RF-073: Usage was accounted
    usage = client.get("/api/v1/ai/usage/me", headers=h_s1).get_json()
    assert usage["used_last_24h"] == 1

    # RF-075: AI activity suggestion saves as draft with ai_generated=True
    sug = client.post(
        "/api/v1/ai/suggest-activities",
        headers=h_admin,
        json={
            "lesson_id": lesson["id"],
            "topic": "Segurança de API",
            "activity_type": "multiple_choice",
            "count": 1,
            "save_as_drafts": True,
        },
    )
    assert sug.status_code == 200
    assert sug.get_json()["requires_human_review"] is True
    assert sug.get_json()["saved_drafts"][0]["ai_generated"] is True


def test_teacher_analytics_tenant_isolation(client, auth_helpers):
    """RF-082 / RF-083: Teacher/org_admin in Org A cannot read Org B analytics or class reports."""
    admin_a = auth_helpers.register("ana.a@orga.edu.br")
    admin_b = auth_helpers.register("ana.b@orgb.edu.br")
    auth_helpers.set_global_roles(admin_a["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(admin_b["user"]["id"], ["org_admin"])
    ha = auth_helpers.auth_headers(admin_a["access_token"])
    hb = auth_helpers.auth_headers(admin_b["access_token"])

    org_b = client.post("/api/v1/organizations", headers=hb, json={"name": "Org B"}).get_json()
    cls_b = client.post(
        f"/api/v1/organizations/{org_b['id']}/classes",
        headers=hb,
        json={"name": "Turma B", "code": "TB1"},
    ).get_json()

    # Org B can read its own overview and class report
    assert (
        client.get(
            f"/api/v1/analytics/overview?organization_id={org_b['id']}", headers=hb
        ).status_code
        == 200
    )
    assert client.get(f"/api/v1/analytics/classes/{cls_b['id']}", headers=hb).status_code == 200

    # Org A is strictly forbidden from reading Org B's overview or class report!
    assert (
        client.get(
            f"/api/v1/analytics/overview?organization_id={org_b['id']}", headers=ha
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/analytics/classes/{cls_b['id']}", headers=ha).status_code == 403
