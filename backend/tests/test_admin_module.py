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
