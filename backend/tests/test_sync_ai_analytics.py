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


def test_ganso_ai_settings_rbac_encryption_and_provider_validation(
    client, auth_helpers, monkeypatch
):
    """Ganso IA: platform_admin RBAC, encrypted key storage, and OpenAI/Gemini/DeepSeek check."""
    import io
    import json
    import urllib.error
    import urllib.request

    from sqlalchemy import select

    from app.core.crypto import decrypt_secret
    from app.extensions import db
    from app.modules.ai_tutor.models import AIProviderSetting
    from app.modules.ai_tutor.providers import (
        GeminiAIProvider,
        OpenAICompatibleProvider,
        get_ai_provider,
    )

    admin = auth_helpers.register("admin.gansoai@uni.edu.br")
    org_admin = auth_helpers.register("orgadmin.gansoai@uni.edu.br")
    teacher = auth_helpers.register("prof.gansoai@uni.edu.br")
    student = auth_helpers.register("aluno.gansoai@uni.edu.br")
    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(org_admin["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(teacher["user"]["id"], ["teacher"])

    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_org = auth_helpers.auth_headers(org_admin["access_token"])
    h_teacher = auth_helpers.auth_headers(teacher["access_token"])
    h_student = auth_helpers.auth_headers(student["access_token"])

    # 1. Strict RBAC: ONLY platform_admin can access Ganso IA settings or validate keys
    for headers in (h_org, h_teacher, h_student):
        assert client.get("/api/v1/ai/settings", headers=headers).status_code == 403
        assert (
            client.put(
                "/api/v1/ai/settings",
                headers=headers,
                json={"provider": "openai", "api_key": "sk-test-1234567890"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/ai/settings/validate",
                headers=headers,
                json={"provider": "openai", "api_key": "sk-test-1234567890"},
            ).status_code
            == 403
        )

    # 2. Default state lists OpenAI, Gemini, DeepSeek
    initial = client.get("/api/v1/ai/settings", headers=h_admin)
    assert initial.status_code == 200
    init_data = initial.get_json()
    assert init_data["active_provider"] == "local"
    assert [p["id"] for p in init_data["providers"]] == ["openai", "gemini", "deepseek"]

    # 3. Save OpenAI key -> encrypted at rest, never returned raw
    raw_openai_key = "sk-proj-supersecret-9876543210"
    saved = client.put(
        "/api/v1/ai/settings",
        headers=h_admin,
        json={"provider": "openai", "model": "gpt-4o-mini", "api_key": raw_openai_key},
    )
    assert saved.status_code == 200
    saved_data = saved.get_json()
    assert raw_openai_key not in json.dumps(saved_data)
    assert saved_data["active_provider"] == "openai"
    assert saved_data["active_model"] == "gpt-4o-mini"
    openai_cfg = next(p for p in saved_data["providers"] if p["id"] == "openai")
    assert openai_cfg["has_api_key"] is True
    assert openai_cfg["api_key_masked"] == "sk-p••••••3210"

    with client.application.app_context():
        row = db.session.scalar(
            select(AIProviderSetting).where(AIProviderSetting.scope == "platform")
        )
        assert row is not None
        enc_val = row.provider_configs_json["openai"]["encrypted_api_key"]
        assert enc_val.startswith("enc:v1:")
        assert raw_openai_key not in enc_val
        assert decrypt_secret(enc_val) == raw_openai_key
        prov_instance = get_ai_provider()
        assert isinstance(prov_instance, OpenAICompatibleProvider)
        assert prov_instance.provider_id == "openai"
        assert prov_instance.model_name == "gpt-4o-mini"

    # 4. Validate keys across OpenAI, Gemini, and DeepSeek with mocked outbound HTTPS
    seen_requests: list[tuple[str, dict[str, str]]] = []

    class _FakeResp:
        def __init__(self, body: dict, status: int = 200):
            self._body = json.dumps(body).encode("utf-8")
            self.status = status

        def read(self):
            return self._body

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(req, timeout=12):
        headers_lower = {k.lower(): v for k, v in req.header_items()}
        seen_requests.append((req.full_url, headers_lower))
        if "api.openai.com" in req.full_url:
            if headers_lower.get("authorization") == f"Bearer {raw_openai_key}":
                return _FakeResp({"data": [{"id": "gpt-4o-mini"}]})
            raise urllib.error.HTTPError(
                req.full_url,
                401,
                "Unauthorized",
                {},
                io.BytesIO(b'{"error":{"message":"Incorrect API key provided"}}'),
            )
        if "generativelanguage.googleapis.com" in req.full_url:
            if headers_lower.get("x-goog-api-key") == "AIzaSyValidGeminiKey9999":
                return _FakeResp({"models": [{"name": "models/gemini-2.5-flash"}]})
            err_body = b'{"error":{"status":"INVALID_ARGUMENT","message":"API key not valid"}}'
            raise urllib.error.HTTPError(
                req.full_url,
                400,
                "Bad Request",
                {},
                io.BytesIO(err_body),
            )
        if "api.deepseek.com" in req.full_url:
            if headers_lower.get("authorization") == "Bearer sk-deepseek-valid-123456":
                return _FakeResp({"data": [{"id": "deepseek-chat"}]})
            raise urllib.error.HTTPError(
                req.full_url,
                401,
                "Unauthorized",
                {},
                io.BytesIO(b'{"error":{"message":"Authentication Fails"}}'),
            )
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)

    # Validate already-saved OpenAI key (no api_key in body)
    val_openai = client.post(
        "/api/v1/ai/settings/validate",
        headers=h_admin,
        json={"provider": "openai", "model": "gpt-4o-mini"},
    )
    assert val_openai.status_code == 200
    assert val_openai.get_json()["validation"]["valid"] is True
    openai_after = next(
        p for p in val_openai.get_json()["settings"]["providers"] if p["id"] == "openai"
    )
    assert openai_after["last_check_status"] == "valid"

    # Validate invalid Gemini key (maps HTTP 400 API key not valid -> INVALID_API_KEY)
    val_gem_bad = client.post(
        "/api/v1/ai/settings/validate",
        headers=h_admin,
        json={"provider": "gemini", "model": "gemini-2.5-flash", "api_key": "AIzaSyInvalidKey0000"},
    )
    assert val_gem_bad.status_code == 200
    assert val_gem_bad.get_json()["validation"]["valid"] is False
    assert val_gem_bad.get_json()["validation"]["error_code"] == "INVALID_API_KEY"

    # Validate valid Gemini key with save_if_valid=True -> activates GeminiAIProvider
    val_gem_ok = client.post(
        "/api/v1/ai/settings/validate",
        headers=h_admin,
        json={
            "provider": "gemini",
            "model": "gemini-2.5-flash",
            "api_key": "AIzaSyValidGeminiKey9999",
            "save_if_valid": True,
        },
    )
    assert val_gem_ok.status_code == 200
    assert val_gem_ok.get_json()["validation"]["valid"] is True
    assert val_gem_ok.get_json()["settings"]["active_provider"] == "gemini"
    # Key must go in header, NEVER in URL query string
    gemini_urls = [u for u, _ in seen_requests if "generativelanguage" in u]
    assert gemini_urls and all("key=" not in u for u in gemini_urls)

    with client.application.app_context():
        assert isinstance(get_ai_provider(), GeminiAIProvider)

    # Validate valid DeepSeek key and activate it
    val_ds_ok = client.post(
        "/api/v1/ai/settings/validate",
        headers=h_admin,
        json={
            "provider": "deepseek",
            "model": "deepseek-chat",
            "api_key": "sk-deepseek-valid-123456",
            "save_if_valid": True,
        },
    )
    assert val_ds_ok.status_code == 200
    assert val_ds_ok.get_json()["validation"]["valid"] is True
    assert val_ds_ok.get_json()["settings"]["active_provider"] == "deepseek"
    with client.application.app_context():
        ds_prov = get_ai_provider()
        assert isinstance(ds_prov, OpenAICompatibleProvider)
        assert ds_prov.provider_id == "deepseek"

    # 5. Clear active provider key -> falls back to local mode
    cleared = client.put(
        "/api/v1/ai/settings",
        headers=h_admin,
        json={"provider": "deepseek", "clear_api_key": True},
    )
    assert cleared.status_code == 200
    assert cleared.get_json()["active_provider"] == "local"
