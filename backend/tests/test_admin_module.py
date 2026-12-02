from __future__ import annotations


def test_admin_users_crud_invites_scoping_and_anti_escalation(client, auth_helpers):
    """Section 17.1 & 17.3: Full Users CRUD, passwordless invites, scoping, anti-escalation."""
    padmin = auth_helpers.register("padmin.adm@uni.edu.br", full_name="Admin Plataforma")
    org_a_admin = auth_helpers.register("orga.adm@uni.edu.br", full_name="Gestora Org A")
    teacher = auth_helpers.register("prof.adm@uni.edu.br", full_name="Professor")
    student = auth_helpers.register("aluno.adm@uni.edu.br", full_name="Aluno")

    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(org_a_admin["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(teacher["user"]["id"], ["teacher"])

    hp = auth_helpers.auth_headers(padmin["access_token"])
    hoa = auth_helpers.auth_headers(org_a_admin["access_token"])
    ht = auth_helpers.auth_headers(teacher["access_token"])
    hs = auth_helpers.auth_headers(student["access_token"])

    # Create 2 organizations as platform_admin
    org_a = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Faculdade Alfa", "identifier": "ALFA-01", "trade_name": "Alfa"},
    )
    assert org_a.status_code == 201
    org_a_id = org_a.get_json()["id"]

    org_b = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Faculdade Beta", "identifier": "BETA-01"},
    )
    assert org_b.status_code == 201
    org_b_id = org_b.get_json()["id"]

    # Duplicate identifier rejected with 409
    dup_id = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Outra Alfa", "identifier": "ALFA-01"},
    )
    assert dup_id.status_code == 409

    # Bind org_a_admin strictly to Org A
    add_m = client.post(
        f"/api/v1/organizations/{org_a_id}/members",
        headers=hp,
        json={"user_id": org_a_admin["user"]["id"], "role": "org_admin"},
    )
    assert add_m.status_code == 201

    # Teacher & Student cannot access admin endpoints
    for hdr in (ht, hs):
        assert client.get("/api/v1/admin/dashboard", headers=hdr).status_code == 403
        assert client.get("/api/v1/admin/users", headers=hdr).status_code == 403
        assert client.get("/api/v1/admin/organizations", headers=hdr).status_code == 403

    # Platform admin creates invited user in Org B WITHOUT setting password
    created_b = client.post(
        "/api/v1/admin/users",
        headers=hp,
        json={
            "full_name": "Joao Convidado Beta",
            "email": "joao.beta@uni.edu.br",
            "organization_id": org_b_id,
            "org_role": "teacher",
            "global_roles": ["student"],
            "send_invite": True,
        },
    )
    assert created_b.status_code == 201
    jb = created_b.get_json()
    assert jb["status"] == "invited"
    assert jb["invite_url"] and jb["invite_url"].startswith("/auth?invite=")
    raw_invite_token = jb["invite_url"].split("invite=", 1)[1]

    # Invited user accepts invite and sets their own password
    accepted = client.post(
        "/api/v1/auth/accept-invite",
        json={"token": raw_invite_token, "new_password": "MinhaNovaSenha123!"},
    )
    assert accepted.status_code == 200
    assert accepted.get_json()["user"]["status"] == "active"

    # Org A admin CANNOT grant platform_admin or create user in Org B (anti-escalation)
    esc = client.post(
        "/api/v1/admin/users",
        headers=hoa,
        json={
            "full_name": "Hacker",
            "email": "hacker@uni.edu.br",
            "organization_id": org_a_id,
            "global_roles": ["platform_admin"],
        },
    )
    assert esc.status_code == 403

    cross_create = client.post(
        "/api/v1/admin/users",
        headers=hoa,
        json={
            "full_name": "Intruso Beta",
            "email": "intruso@uni.edu.br",
            "organization_id": org_b_id,
            "org_role": "student",
        },
    )
    assert cross_create.status_code == 403

    # Org A admin CAN create a student in Org A
    created_a = client.post(
        "/api/v1/admin/users",
        headers=hoa,
        json={
            "full_name": "Maria Aluna Alfa",
            "email": "maria.alfa@uni.edu.br",
            "organization_id": org_a_id,
            "org_role": "student",
            "send_invite": True,
        },
    )
    assert created_a.status_code == 201
    maria_id = created_a.get_json()["id"]

    # Org A admin listing users ONLY sees Org A users, never Org B's Joao
    list_oa = client.get("/api/v1/admin/users", headers=hoa)
    assert list_oa.status_code == 200
    emails_oa = {u["email"] for u in list_oa.get_json()["items"]}
    assert "maria.alfa@uni.edu.br" in emails_oa
    assert "joao.beta@uni.edu.br" not in emails_oa

    # Cross-tenant detail/status/org detail strictly blocked
    assert client.get(f"/api/v1/admin/users/{jb['id']}", headers=hoa).status_code == 403
    assert client.get(f"/api/v1/admin/organizations/{org_b_id}", headers=hoa).status_code == 403
    assert (
        client.get(f"/api/v1/admin/dashboard?organization_id={org_b_id}", headers=hoa).status_code
        == 403
    )

    # Suspend & reactivate Maria
    susp = client.post(
        f"/api/v1/admin/users/{maria_id}/status", headers=hoa, json={"status": "suspended"}
    )
    assert susp.status_code == 200
    assert susp.get_json()["status"] == "suspended"

    react = client.post(
        f"/api/v1/admin/users/{maria_id}/status", headers=hoa, json={"status": "active"}
    )
    assert react.status_code == 200
    assert react.get_json()["status"] == "active"

    # Admin cannot suspend self
    self_susp = client.post(
        f"/api/v1/admin/users/{padmin['user']['id']}/status",
        headers=hp,
        json={"status": "suspended"},
    )
    assert self_susp.status_code == 400

    # Organization suspend preserves data and Org detail returns all 6 sections
    org_susp = client.post(
        f"/api/v1/admin/organizations/{org_a_id}/status",
        headers=hp,
        json={"status": "suspended"},
    )
    assert org_susp.status_code == 200
    assert org_susp.get_json()["status"] == "suspended"

    org_detail = client.get(f"/api/v1/admin/organizations/{org_a_id}", headers=hp)
    assert org_detail.status_code == 200
    od = org_detail.get_json()
    assert od["summary"]["total_users"] >= 2
    assert "admins" in od and "courses" in od and "audit_logs" in od


def test_admin_dashboard_gamification_settings_integrations_and_audit(client, auth_helpers):
    """Section 17.4–17.6: Dashboard metrics, Gamification rules, Platform settings, Integrations."""
    padmin = auth_helpers.register("padmin.gam@uni.edu.br", full_name="Admin Gamificacao")
    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])
    hp = auth_helpers.auth_headers(padmin["access_token"])

    # Dashboard returns real counts & role breakdown
    dash = client.get("/api/v1/admin/dashboard?days=30", headers=hp)
    assert dash.status_code == 200
    d = dash.get_json()
    assert d["kpis"]["total_users"] >= 1
    assert len(d["users_by_role"]) == 4
    assert "ai_status" in d and "integrations_status" in d

    # Gamification GET + update XP/streak settings + version increment
    gam_get = client.get("/api/v1/admin/gamification", headers=hp)
    assert gam_get.status_code == 200
    v1 = gam_get.get_json()["settings"]["version"]

    gam_put = client.put(
        "/api/v1/admin/gamification/settings",
        headers=hp,
        json={
            "xp_easy": 12,
            "xp_medium": 18,
            "xp_hard": 25,
            "xp_lesson_complete": 30,
            "xp_accuracy_bonus": 15,
            "xp_streak_bonus": 20,
            "xp_daily_cap": 600,
            "anti_farming_cooldown_hours": 12,
            "default_timezone": "America/Sao_Paulo",
            "streak_min_xp_per_day": 15,
            "streak_default_freezes": 2,
        },
    )
    assert gam_put.status_code == 200
    assert gam_put.get_json()["settings"]["version"] == v1 + 1
    assert gam_put.get_json()["settings"]["xp_lesson_complete"] == 30

    # Non-monotonic levels rejected
    bad_lvl = client.put(
        "/api/v1/admin/gamification/levels",
        headers=hp,
        json={
            "levels": [
                {"level": 1, "name": "Inicio", "min_xp": 100},
                {"level": 2, "name": "Erro", "min_xp": 50},
            ]
        },
    )
    assert bad_lvl.status_code == 422

    # Create achievement
    ach_new = client.post(
        "/api/v1/admin/gamification/achievements",
        headers=hp,
        json={
            "title": "Maratona Academica",
            "description": "Concluiu 10 licoes completas.",
            "icon": "award",
            "criteria_type": "lessons_completed",
            "criteria_threshold": 10,
            "xp_reward": 80,
            "is_active": True,
            "display_order": 99,
        },
    )
    assert ach_new.status_code == 201
    assert any(a["title"] == "Maratona Academica" for a in ach_new.get_json()["achievements"])

    # Platform settings persistence
    ps_put = client.put(
        "/api/v1/admin/platform-settings",
        headers=hp,
        json={
            "platform_name": "DuoGooses Graduacao",
            "password_min_length": 10,
            "ai_daily_user_limit": 80,
        },
    )
    assert ps_put.status_code == 200
    assert ps_put.get_json()["general"]["platform_name"] == "DuoGooses Graduacao"
    assert ps_put.get_json()["security"]["password_min_length"] == 10

    # Integrations readiness includes Kiwify conceptual flow
    integ = client.get("/api/v1/admin/integrations", headers=hp)
    assert integ.status_code == 200
    assert integ.get_json()["kiwify"]["status"] == "planned"
    assert "Produto Kiwify" in integ.get_json()["kiwify"]["architecture_flow"]

    # Audit logs filterable by category & resolved actor_name
    aud = client.get("/api/v1/audit-logs?category=gamification&days=7", headers=hp)
    assert aud.status_code == 200
    aud_items = aud.get_json()["items"]
    assert len(aud_items) >= 2
    assert all(item["category"] == "gamification" for item in aud_items)
    assert aud_items[0]["actor_name"] == "Admin Gamificacao"


def test_multi_tenant_hardening_suspended_org_teacher_binding_analytics_and_member_unlink(
    client, auth_helpers
):
    """End-to-end verification of multi-tenant, institution, teacher and student linkages."""
    padmin = auth_helpers.register("padmin.mt@uni.edu.br", full_name="Platform Admin MT")
    org_admin = auth_helpers.register("gestor.mt@uni.edu.br", full_name="Gestor MT")
    teacher_a = auth_helpers.register("profa.mt@uni.edu.br", full_name="Prof A MT")
    teacher_b = auth_helpers.register("profb.mt@uni.edu.br", full_name="Prof B MT")
    student = auth_helpers.register("aluno.mt@uni.edu.br", full_name="Aluno MT")

    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(org_admin["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(teacher_a["user"]["id"], ["teacher"])
    auth_helpers.set_global_roles(teacher_b["user"]["id"], ["teacher"])

    hp = auth_helpers.auth_headers(padmin["access_token"])
    hoa = auth_helpers.auth_headers(org_admin["access_token"])
    hta = auth_helpers.auth_headers(teacher_a["access_token"])
    htb = auth_helpers.auth_headers(teacher_b["access_token"])
    hs = auth_helpers.auth_headers(student["access_token"])

    # Create 2 institutions: Org 1 (active) & Org 2 (empty for analytics zero-leak test)
    org1_res = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Universidade Tenant Um", "identifier": "UT-01"},
    )
    assert org1_res.status_code == 201
    org1_id = org1_res.get_json()["id"]

    org2_res = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Universidade Vazia", "identifier": "UT-02"},
    )
    assert org2_res.status_code == 201
    org2_id = org2_res.get_json()["id"]

    # Bind memberships to Org 1
    for email, role in [
        ("gestor.mt@uni.edu.br", "org_admin"),
        ("profa.mt@uni.edu.br", "teacher"),
        ("profb.mt@uni.edu.br", "teacher"),
        ("aluno.mt@uni.edu.br", "student"),
    ]:
        m = client.post(
            f"/api/v1/organizations/{org1_id}/members",
            headers=hp,
            json={"email": email, "role": role},
        )
        assert m.status_code == 201

    # 1. Auto-bind organization_id when org_admin creates a course/subject omitting organization_id
    dp_res = client.post(
        "/api/v1/builder/degree-programs",
        headers=hoa,
        json={"code": "SIS-MT", "title": "Sistemas Tenant 1", "status": "published"},
    )
    assert dp_res.status_code == 201
    dp_data = dp_res.get_json()
    assert dp_data["organization_id"] == org1_id
    dp_id = dp_data["id"]

    subj_res = client.post(
        "/api/v1/builder/subjects",
        headers=hoa,
        json={
            "degree_program_id": dp_id,
            "code": "ALG-MT",
            "title": "Algoritmos Tenant 1",
            "status": "published",
        },
    )
    assert subj_res.status_code == 201
    subj_data = subj_res.get_json()
    assert subj_data["organization_id"] == org1_id
    subj_id = subj_data["id"]

    # 2. Institutional author CANNOT edit a global (organization_id=None) subject
    global_subj = client.post(
        "/api/v1/builder/subjects",
        headers=hp,
        json={"code": "GLOB-MT", "title": "Disciplina Global", "status": "published"},
    )
    assert global_subj.status_code == 201
    global_subj_id = global_subj.get_json()["id"]
    assert (
        client.patch(
            f"/api/v1/builder/subjects/{global_subj_id}",
            headers=hoa,
            json={"title": "Tentativa Global"},
        ).status_code
        == 403
    )

    # 3. Assign Teacher A explicitly to Course 1 -> Teacher A can edit, Teacher B gets 403
    assign_res = client.patch(
        f"/api/v1/admin/users/{teacher_a['user']['id']}",
        headers=hoa,
        json={"course_ids": [dp_id]},
    )
    assert assign_res.status_code == 200

    assert (
        client.patch(
            f"/api/v1/builder/subjects/{subj_id}",
            headers=hta,
            json={"title": "Algoritmos Editado Prof A"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/builder/subjects/{subj_id}",
            headers=htb,
            json={"title": "Tentativa Prof B"},
        ).status_code
        == 403
    )
    # Also blocked on nested module creation for Teacher B
    assert (
        client.post(
            f"/api/v1/builder/subjects/{subj_id}/modules",
            headers=htb,
            json={"title": "Modulo Nao Autorizado"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/builder/subjects/{subj_id}/modules",
            headers=hta,
            json={"title": "Modulo Autorizado Prof A"},
        ).status_code
        == 201
    )

    # 4. Publish Org 1 subject -> Student can view it while Org 1 is active
    pub_res = client.post(f"/api/v1/content/subject/{subj_id}/publish", headers=hoa)
    assert pub_res.status_code == 200
    assert client.get(f"/api/v1/subjects/{subj_id}", headers=hs).status_code == 200

    # Suspend Org 1 -> operational access blocked for student & teacher_a,
    # while org_admin can still inspect Org 1 detail in /admin/organizations/<id>
    susp = client.post(
        f"/api/v1/admin/organizations/{org1_id}/status",
        headers=hp,
        json={"status": "suspended"},
    )
    assert susp.status_code == 200

    assert client.get(f"/api/v1/subjects/{subj_id}", headers=hs).status_code == 403
    assert (
        client.patch(
            f"/api/v1/builder/subjects/{subj_id}",
            headers=hta,
            json={"title": "Bloqueado Suspensa"},
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/admin/organizations/{org1_id}", headers=hoa).status_code == 200

    # Reactivate Org 1 -> student & teacher_a immediately regain access (data preserved)
    react = client.post(
        f"/api/v1/admin/organizations/{org1_id}/status",
        headers=hp,
        json={"status": "active"},
    )
    assert react.status_code == 200
    assert client.get(f"/api/v1/subjects/{subj_id}", headers=hs).status_code == 200

    # 5. Analytics overview for empty Org 2 returns strictly zeros (no cross-scope leakage)
    an_empty = client.get(f"/api/v1/analytics/overview?organization_id={org2_id}", headers=hp)
    assert an_empty.status_code == 200
    an_data = an_empty.get_json()
    assert an_data["kpis"]["attempts_14d"] == 0
    assert an_data["kpis"]["active_learners_14d"] == 0
    assert an_data["kpis"]["completed_lessons_total"] == 0
    assert an_data["competency_mastery"] == []
    assert an_data["daily_trend"] == []

    # 6. Member unlink: org_admin cannot unlink self, CAN unlink student -> loses access
    assert (
        client.delete(
            f"/api/v1/organizations/{org1_id}/members/{org_admin['user']['id']}",
            headers=hoa,
        ).status_code
        == 400
    )
    unlink = client.delete(
        f"/api/v1/organizations/{org1_id}/members/{student['user']['id']}",
        headers=hoa,
    )
    assert unlink.status_code == 200
    assert client.get(f"/api/v1/subjects/{subj_id}", headers=hs).status_code == 403


def test_resend_integration_rbac_encryption_validation_test_email_and_invite_dispatch(
    app, client, auth_helpers, monkeypatch
):
    """Verifies Resend config CRUD, Fernet encryption, validation, test email & invite sending."""
    from sqlalchemy import select

    from app.core import email as email_mod
    from app.extensions import db
    from app.modules.admin.models import IntegrationConfig

    padmin = auth_helpers.register("padmin.resend@uni.edu.br", full_name="Admin Resend")
    org_admin = auth_helpers.register("gestor.resend@uni.edu.br", full_name="Gestor Resend")
    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(org_admin["user"]["id"], ["org_admin"])

    hp = auth_helpers.auth_headers(padmin["access_token"])
    hoa = auth_helpers.auth_headers(org_admin["access_token"])

    # RBAC: non-platform_admin blocked from Resend endpoints
    assert (
        client.put(
            "/api/v1/admin/integrations/resend",
            headers=hoa,
            json={"enabled": True, "from_email": "noreply@mail.gooses.cc"},
        ).status_code
        == 403
    )
    assert (
        client.post("/api/v1/admin/integrations/resend/validate", headers=hoa, json={}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/admin/integrations/resend/test-email",
            headers=hoa,
            json={"to_email": "gestor.resend@uni.edu.br"},
        ).status_code
        == 403
    )

    # Enabling without API key fails with 422
    bad_save = client.put(
        "/api/v1/admin/integrations/resend",
        headers=hp,
        json={"enabled": True, "from_name": "DuoGooses", "from_email": "noreply@mail.gooses.cc"},
    )
    assert bad_save.status_code == 422

    # Save encrypted API key + active Resend settings
    fake_key = "re_unit_test_dummy_key_99887766"
    save_res = client.put(
        "/api/v1/admin/integrations/resend",
        headers=hp,
        json={
            "enabled": True,
            "api_key": fake_key,
            "from_name": "DuoGooses",
            "from_email": "noreply@mail.gooses.cc",
            "reply_to": "suporte@mail.gooses.cc",
            "app_base_url": "https://app.gooses.cc",
        },
    )
    assert save_res.status_code == 200
    saved = save_res.get_json()
    assert saved["status"] == "active"
    assert saved["enabled"] is True
    assert saved["has_api_key"] is True
    assert fake_key not in str(saved)
    assert saved["api_key_masked"].startswith("re_u")

    # Verify encrypted at rest in DB
    with app.app_context():
        row = db.session.scalar(
            select(IntegrationConfig).where(IntegrationConfig.provider == "resend")
        )
        assert row is not None
        assert str(row.config_json.get("api_key_encrypted", "")).startswith("enc:v1:")
        assert fake_key not in str(row.config_json)

    # Mock Resend HTTP API: Full access validation + Sending-only validation + Email dispatch
    sent_payloads: list[dict] = []

    def fake_http(method: str, url: str, api_key: str, payload=None):
        assert api_key == fake_key
        if method == "GET" and url.endswith("/domains"):
            return (
                200,
                {
                    "data": [
                        {
                            "id": "dom-1",
                            "name": "mail.gooses.cc",
                            "status": "verified",
                            "region": "sa-east-1",
                        }
                    ]
                },
            )
        if method == "POST" and url.endswith("/emails"):
            sent_payloads.append(payload)
            return 200, {"id": "re_msg_001"}
        return 404, {"message": "not found"}

    monkeypatch.setattr(email_mod, "_http_json_request", fake_http)

    val_res = client.post("/api/v1/admin/integrations/resend/validate", headers=hp, json={})
    assert val_res.status_code == 200
    val_body = val_res.get_json()
    assert val_body["valid"] is True
    assert val_body["scope"] == "full_access"
    assert val_body["domains"][0]["name"] == "mail.gooses.cc"

    # Also test restricted sending-only Resend key handling
    monkeypatch.setattr(
        email_mod,
        "_http_json_request",
        lambda m, u, k, p=None: (
            401,
            {
                "name": "restricted_api_key",
                "message": "This API key is restricted to only send emails",
            },
        ),
    )
    val_restricted = client.post(
        "/api/v1/admin/integrations/resend/validate",
        headers=hp,
        json={"api_key": "re_sending_only_123456"},
    )
    assert val_restricted.status_code == 200
    assert val_restricted.get_json()["valid"] is True
    assert val_restricted.get_json()["scope"] == "sending_only"

    # Restore fake_http for test email & invite dispatch
    monkeypatch.setattr(email_mod, "_http_json_request", fake_http)

    test_mail = client.post(
        "/api/v1/admin/integrations/resend/test-email",
        headers=hp,
        json={"to_email": "destino@uni.edu.br"},
    )
    assert test_mail.status_code == 200
    assert test_mail.get_json()["sent"] is True
    assert test_mail.get_json()["message_id"] == "re_msg_001"
    assert sent_payloads[-1]["from"] == "DuoGooses <noreply@mail.gooses.cc>"
    assert sent_payloads[-1]["to"] == ["destino@uni.edu.br"]

    # Creating an invited user automatically sends invite via Resend
    inv_user = client.post(
        "/api/v1/admin/users",
        headers=hp,
        json={
            "full_name": "Convidada Resend",
            "email": "convidada.resend@uni.edu.br",
            "send_invite": True,
        },
    )
    assert inv_user.status_code == 201
    assert inv_user.get_json()["email_sent"] is True
    assert sent_payloads[-1]["to"] == ["convidada.resend@uni.edu.br"]
    assert "https://app.gooses.cc/auth?invite=" in sent_payloads[-1]["html"]

    # Clear API key cleans stored secret
    clear_res = client.put(
        "/api/v1/admin/integrations/resend",
        headers=hp,
        json={"enabled": False, "clear_api_key": True, "from_name": "DuoGooses", "from_email": ""},
    )
    assert clear_res.status_code == 200
    assert clear_res.get_json()["has_api_key"] is False
    assert clear_res.get_json()["status"] == "not_configured"


def test_logo_upload_validation_serving_and_binding_to_org_and_platform(
    app, client, auth_helpers, tmp_path
):
    """Verifies magic-byte logo upload, size limit, public serving and org/platform binding."""
    import io

    app.config["UPLOAD_DIR"] = str(tmp_path)

    padmin = auth_helpers.register("padmin.logo@uni.edu.br", full_name="Admin Logo")
    student = auth_helpers.register("aluno.logo@uni.edu.br", full_name="Aluno Logo")
    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])

    hp = auth_helpers.auth_headers(padmin["access_token"])
    hs = auth_helpers.auth_headers(student["access_token"])

    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

    # RBAC: student blocked
    assert (
        client.post(
            "/api/v1/admin/uploads/logo",
            headers=hs,
            data={"file": (io.BytesIO(valid_png), "logo.png")},
            content_type="multipart/form-data",
        ).status_code
        == 403
    )

    # Reject disguised SVG/XSS payload even with .png filename
    svg_payload = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
    bad_fmt = client.post(
        "/api/v1/admin/uploads/logo",
        headers=hp,
        data={"file": (io.BytesIO(svg_payload), "evil.png")},
        content_type="multipart/form-data",
    )
    assert bad_fmt.status_code == 422
    assert bad_fmt.get_json()["code"] == "INVALID_IMAGE_FORMAT"

    # Reject oversized file (> 2 MB)
    too_big = b"\x89PNG\r\n\x1a\n" + b"\x00" * (2 * 1024 * 1024 + 10)
    big_res = client.post(
        "/api/v1/admin/uploads/logo",
        headers=hp,
        data={"file": (io.BytesIO(too_big), "huge.png")},
        content_type="multipart/form-data",
    )
    assert big_res.status_code == 422
    assert big_res.get_json()["code"] == "FILE_TOO_LARGE"

    # Valid PNG upload succeeds and is served safely without auth
    up = client.post(
        "/api/v1/admin/uploads/logo",
        headers=hp,
        data={"file": (io.BytesIO(valid_png), "brand.png")},
        content_type="multipart/form-data",
    )
    assert up.status_code == 201
    up_body = up.get_json()
    logo_url = up_body["url"]
    assert logo_url.startswith("/api/v1/admin/uploads/logos/logo_")
    assert logo_url.endswith(".png")

    served = client.get(logo_url)
    assert served.status_code == 200
    assert served.mimetype == "image/png"
    assert served.headers.get("X-Content-Type-Options") == "nosniff"
    assert served.data == valid_png

    # Invalid filename / traversal rejected with 404
    assert client.get("/api/v1/admin/uploads/logos/not_a_valid_file.png").status_code == 404

    # Uploaded logo URL accepted on Platform Settings AND Organization creation
    ps = client.put(
        "/api/v1/admin/platform-settings",
        headers=hp,
        json={"logo_url": logo_url},
    )
    assert ps.status_code == 200
    assert ps.get_json()["general"]["logo_url"] == logo_url

    org = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Universidade Com Logo", "logo_url": logo_url},
    )
    assert org.status_code == 201
    assert org.get_json()["logo_url"] == logo_url


def test_delete_organization_empty_unlink_transfer_and_cascade_preserves_user_accounts(
    client, auth_helpers
):
    """Verifies DELETE /admin/organizations/<id> in all modes:
    empty delete, 409 dependency guard, unlink/transfer courses, and delete_all cascade
    with runtime lesson sessions/attempts — while ALWAYS preserving user accounts & audit logs."""
    padmin = auth_helpers.register("padmin.delorg@uni.edu.br", full_name="Admin DelOrg")
    org_admin = auth_helpers.register("gestor.delorg@uni.edu.br", full_name="Gestor DelOrg")
    student = auth_helpers.register("aluno.delorg@uni.edu.br", full_name="Aluno DelOrg")
    auth_helpers.set_global_roles(padmin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(org_admin["user"]["id"], ["org_admin"])

    hp = auth_helpers.auth_headers(padmin["access_token"])
    hoa = auth_helpers.auth_headers(org_admin["access_token"])
    hs = auth_helpers.auth_headers(student["access_token"])

    # 1. Empty org deletes cleanly directly; org_admin is forbidden (403)
    empty_org = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Instituicao Vazia Del"},
    ).get_json()
    assert (
        client.delete(f"/api/v1/admin/organizations/{empty_org['id']}", headers=hoa).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/admin/organizations/{empty_org['id']}", headers=hp).status_code
        == 200
    )

    # 2. Create Org A & Org B; link student + course + subject + published lesson + attempt in Org A
    org_a = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Faculdade Origem", "slug": "fac-origem"},
    ).get_json()
    org_b = client.post(
        "/api/v1/admin/organizations",
        headers=hp,
        json={"name": "Faculdade Destino", "slug": "fac-destino"},
    ).get_json()

    assert (
        client.post(
            f"/api/v1/organizations/{org_a['id']}/members",
            headers=hp,
            json={"email": "aluno.delorg@uni.edu.br", "role": "student"},
        ).status_code
        == 201
    )
    dp = client.post(
        "/api/v1/builder/degree-programs",
        headers=hp,
        json={
            "organization_id": org_a["id"],
            "code": "DEL-C1",
            "title": "Curso Preservado",
            "status": "published",
        },
    ).get_json()
    subj = client.post(
        "/api/v1/builder/subjects",
        headers=hp,
        json={
            "organization_id": org_a["id"],
            "degree_program_id": dp["id"],
            "code": "DEL-S1",
            "title": "Disciplina Preservada",
        },
    ).get_json()
    mod = client.post(
        f"/api/v1/builder/subjects/{subj['id']}/modules",
        headers=hp,
        json={"title": "Mod Del"},
    ).get_json()
    lesson = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=hp,
        json={"title": "Licao Del"},
    ).get_json()
    assert (
        client.post(
            f"/api/v1/builder/lessons/{lesson['id']}/activities",
            headers=hp,
            json={
                "activity_type": "true_false",
                "difficulty": "easy",
                "prompt": "Avalie:",
                "content_payload": {"statement": "2+2=4"},
                "answer_key": {"correct": True},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(f"/api/v1/content/lesson/{lesson['id']}/publish", headers=hp).status_code == 200
    )
    assert (
        client.post(f"/api/v1/content/subject/{subj['id']}/publish", headers=hp).status_code == 200
    )

    # Student starts session & submits attempt so runtime FK refs exist!
    sess = client.post(
        "/api/v1/lesson-sessions", headers=hs, json={"lesson_id": lesson["id"]}
    ).get_json()
    av_id = sess["lesson"]["activities"][0]["activity_version_id"]
    assert (
        client.post(
            "/api/v1/attempts",
            headers=hs,
            json={
                "activity_version_id": av_id,
                "lesson_session_id": sess["session"]["id"],
                "submitted_answer": {"value": True},
                "client_event_id": "delorg-att-1",
            },
        ).status_code
        == 200
    )

    # Guard 1: DELETE without content_action returns 409 ORG_HAS_DEPENDENCIES
    guard409 = client.delete(f"/api/v1/admin/organizations/{org_a['id']}", headers=hp)
    assert guard409.status_code == 409
    assert guard409.get_json()["code"] == "ORG_HAS_DEPENDENCIES"
    assert guard409.get_json()["details"]["courses_count"] == 1
    assert guard409.get_json()["details"]["members_count"] == 1

    # Guard 2: Wrong confirm_name returns 422 CONFIRMATION_REQUIRED
    guard422 = client.delete(
        f"/api/v1/admin/organizations/{org_a['id']}",
        headers=hp,
        json={"content_action": "unlink", "confirm_name": "nome-errado"},
    )
    assert guard422.status_code == 422

    # 3. Delete Org A preserving & transferring courses to Org B
    del_unlink = client.delete(
        f"/api/v1/admin/organizations/{org_a['id']}",
        headers=hp,
        json={
            "content_action": "unlink",
            "target_organization_id": org_b["id"],
            "confirm_name": "fac-origem",
        },
    )
    assert del_unlink.status_code == 200
    assert client.get(f"/api/v1/admin/organizations/{org_a['id']}", headers=hp).status_code == 404

    # Course & Subject are preserved inside Org B!
    org_b_det = client.get(f"/api/v1/admin/organizations/{org_b['id']}", headers=hp).get_json()
    assert org_b_det["summary"]["courses_count"] == 1
    assert org_b_det["summary"]["subjects_count"] == 1

    # Student account is STILL active and cleanly unlinked from Org A!
    me_after = client.get("/api/v1/users/me", headers=hs)
    assert me_after.status_code == 200
    assert me_after.get_json()["organizations"] == []

    # 4. Delete Org B with content_action='delete_all' (even with existing attempts/sessions!)
    del_all = client.delete(
        f"/api/v1/admin/organizations/{org_b['id']}",
        headers=hp,
        json={"content_action": "delete_all", "confirm_name": "Faculdade Destino"},
    )
    assert del_all.status_code == 200
    assert client.get(f"/api/v1/admin/organizations/{org_b['id']}", headers=hp).status_code == 404
    # Student account STILL intact after cascade delete of Org B!
    assert client.get("/api/v1/users/me", headers=hs).status_code == 200
