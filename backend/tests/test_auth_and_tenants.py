from __future__ import annotations


def test_register_login_profile_and_preferences(client, auth_helpers):
    reg = auth_helpers.register("maria@uni.edu.br", full_name="Maria Silva")
    assert reg["user"]["roles"] == ["student"]
    headers = auth_helpers.auth_headers(reg["access_token"])

    me = client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200
    assert me.get_json()["email"] == "maria@uni.edu.br"

    patched = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={"full_name": "Maria Clara Silva", "daily_goal_xp": 80, "timezone": "America/Recife"},
    )
    assert patched.status_code == 200
    assert patched.get_json()["daily_goal_xp"] == 80
    assert patched.get_json()["timezone"] == "America/Recife"

    prefs = client.patch(
        "/api/v1/users/me/preferences",
        headers=headers,
        json={"reduced_motion": True, "sound_effects": False},
    )
    assert prefs.status_code == 200
    assert prefs.get_json()["preferences"]["reduced_motion"] is True
    assert prefs.get_json()["preferences"]["sound_effects"] is False


def test_refresh_token_rotation_and_reuse_detection(client, auth_helpers):
    """Critical Case #7: revoked/rotated refresh token cannot be reused and revokes family."""
    reg = auth_helpers.register("joao@uni.edu.br")
    first_refresh = reg["refresh_token"]

    # First rotation succeeds
    r1 = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": first_refresh},
        headers={"X-Client-Platform": "api-test"},
    )
    assert r1.status_code == 200
    second_refresh = r1.get_json()["refresh_token"]
    assert second_refresh != first_refresh

    # Reusing already-rotated first_refresh triggers TOKEN_REUSE_DETECTED and revokes entire family
    r_reuse = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": first_refresh},
        headers={"X-Client-Platform": "api-test"},
    )
    assert r_reuse.status_code == 401
    assert r_reuse.get_json()["code"] == "TOKEN_REUSE_DETECTED"

    # Now even second_refresh (same family) must be revoked!
    r_after = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": second_refresh},
        headers={"X-Client-Platform": "api-test"},
    )
    assert r_after.status_code == 401


def test_cookie_refresh_enforces_csrf(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "csrf@uni.edu.br",
            "password": "SenhaForte123!",
            "full_name": "Cookie User",
        },
    )
    assert reg.status_code == 201
    csrf_token = reg.get_json()["csrf_token"]

    # Without X-CSRF-Token header -> 403
    no_csrf = client.post("/api/v1/auth/refresh", json={})
    assert no_csrf.status_code == 403
    assert no_csrf.get_json()["code"] == "CSRF_FAILED"

    # With matching X-CSRF-Token header -> 200
    with_csrf = client.post(
        "/api/v1/auth/refresh",
        json={},
        headers={"X-CSRF-Token": csrf_token},
    )
    assert with_csrf.status_code == 200


def test_logout_revokes_refresh_token(client, auth_helpers):
    reg = auth_helpers.register("logout@uni.edu.br")
    refresh_token = reg["refresh_token"]

    out = client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": refresh_token},
        headers=auth_helpers.auth_headers(reg["access_token"]),
    )
    assert out.status_code == 200

    again = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert again.status_code == 401


def test_password_reset_flow_and_session_revocation(client, auth_helpers):
    reg = auth_helpers.register("reset@uni.edu.br", password="OldPassword123!")
    old_refresh = reg["refresh_token"]

    forgot = client.post("/api/v1/auth/password/forgot", json={"email": "reset@uni.edu.br"})
    assert forgot.status_code == 202
    debug_token = forgot.get_json()["debug_reset_token"]

    reset = client.post(
        "/api/v1/auth/password/reset",
        json={"token": debug_token, "new_password": "NewPassword456!"},
    )
    assert reset.status_code == 200

    # Old refresh token revoked
    assert (
        client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh}).status_code == 401
    )
    # Old password fails, new password succeeds
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@uni.edu.br", "password": "OldPassword123!"},
    )
    assert bad.status_code == 401
    good = auth_helpers.login("reset@uni.edu.br", "NewPassword456!")
    assert good["access_token"]


def test_multi_tenant_isolation_between_organizations(client, auth_helpers):
    """Critical Case #1: User in Org A cannot read/edit/enroll in Org B."""
    admin_a = auth_helpers.register("admin.a@orga.edu.br", full_name="Admin Org A")
    admin_b = auth_helpers.register("admin.b@orgb.edu.br", full_name="Admin Org B")
    student_b = auth_helpers.register("aluno.b@orgb.edu.br", full_name="Aluno B")

    auth_helpers.set_global_roles(admin_a["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(admin_b["user"]["id"], ["org_admin"])

    headers_a = auth_helpers.auth_headers(admin_a["access_token"])
    headers_b = auth_helpers.auth_headers(admin_b["access_token"])
    headers_student_b = auth_helpers.auth_headers(student_b["access_token"])

    # Student cannot create org or view admin users
    assert (
        client.post(
            "/api/v1/organizations", headers=headers_student_b, json={"name": "Nope"}
        ).status_code
        == 403
    )
    assert client.get("/api/v1/admin/users", headers=headers_student_b).status_code == 403

    org_a = client.post(
        "/api/v1/organizations", headers=headers_a, json={"name": "Universidade A"}
    ).get_json()
    org_b = client.post(
        "/api/v1/organizations", headers=headers_b, json={"name": "Universidade B"}
    ).get_json()

    # Org B creates a class and enrolls student_b
    cls_b = client.post(
        f"/api/v1/organizations/{org_b['id']}/classes",
        headers=headers_b,
        json={"name": "Turma 2026.1", "code": "T2026-1", "term": "2026.1"},
    )
    assert cls_b.status_code == 201
    class_b_id = cls_b.get_json()["id"]

    enroll = client.post(
        f"/api/v1/organizations/{org_b['id']}/classes/{class_b_id}/enrollments",
        headers=headers_b,
        json={"email": "aluno.b@orgb.edu.br"},
    )
    assert enroll.status_code == 201

    # Org A admin MUST NOT read, update, list members/classes/enrollments/audit logs of Org B!
    assert client.get(f"/api/v1/organizations/{org_b['id']}", headers=headers_a).status_code == 403
    assert (
        client.patch(
            f"/api/v1/organizations/{org_b['id']}",
            headers=headers_a,
            json={"name": "Hacked"},
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/organizations/{org_b['id']}/members", headers=headers_a).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/organizations/{org_b['id']}/classes", headers=headers_a).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/organizations/{org_b['id']}/classes/{class_b_id}/enrollments",
            headers=headers_a,
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/audit-logs?organization_id={org_b['id']}",
            headers=headers_a,
        ).status_code
        == 403
    )

    # Listing organizations for admin_a returns ONLY Org A
    listed_a = client.get("/api/v1/organizations", headers=headers_a).get_json()
    assert [o["id"] for o in listed_a["items"]] == [org_a["id"]]


def test_lgpd_export_and_account_anonymization(client, auth_helpers):
    reg = auth_helpers.register("lgpd@uni.edu.br", full_name="Titular LGPD")
    headers = auth_helpers.auth_headers(reg["access_token"])

    exp = client.get("/api/v1/users/me/export", headers=headers)
    assert exp.status_code == 200
    assert exp.get_json()["profile"]["email"] == "lgpd@uni.edu.br"

    deleted = client.delete("/api/v1/users/me", headers=headers)
    assert deleted.status_code == 200

    # Subsequent API access and login fail
    assert client.get("/api/v1/users/me", headers=headers).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "lgpd@uni.edu.br", "password": "SenhaForte123!"},
        ).status_code
        == 401
    )


def test_profile_security_password_change_sessions_achievements_and_delete_guard(
    client, auth_helpers
):
    """Profile reorganization: password change, active sessions, avatar guard, reinforced delete."""
    u1 = auth_helpers.register("sec.user1@uni.edu.br", full_name="Aluna Seguranca")
    u2 = auth_helpers.register("sec.user2@uni.edu.br", full_name="Outro Usuario")
    h1 = auth_helpers.auth_headers(u1["access_token"])
    h2 = auth_helpers.auth_headers(u2["access_token"])

    # Invalid avatar URL rejected
    bad_avatar = client.patch(
        "/api/v1/users/me",
        headers=h1,
        json={"avatar_url": "javascript:alert(1)"},
    )
    assert bad_avatar.status_code == 422

    # Valid avatar + preferences update
    ok_me = client.patch(
        "/api/v1/users/me",
        headers=h1,
        json={"full_name": "Aluna Atualizada", "avatar_url": "https://cdn.example.com/a.png"},
    )
    assert ok_me.status_code == 200
    assert ok_me.get_json()["full_name"] == "Aluna Atualizada"
    assert ok_me.get_json()["roles"] == ["student"]

    # Enriched achievements include criteria metadata without altering XP
    ach = client.get("/api/v1/users/me/achievements", headers=h1)
    assert ach.status_code == 200
    items = ach.get_json()["items"]
    assert len(items) > 0
    assert "condition_label" in items[0]
    assert "current_progress" in items[0]
    assert "criteria_threshold" in items[0]

    # Active sessions listing & cross-user isolation
    sessions_resp = client.get("/api/v1/users/me/sessions", headers=h1)
    assert sessions_resp.status_code == 200
    s_items = sessions_resp.get_json()["items"]
    assert len(s_items) >= 1
    first_sid = s_items[0]["id"]
    # User 2 cannot revoke User 1's session
    assert client.delete(f"/api/v1/users/me/sessions/{first_sid}", headers=h2).status_code == 404
    assert client.delete(f"/api/v1/users/me/sessions/{first_sid}", headers=h1).status_code == 200

    # Password change: wrong current password rejected, valid accepted
    bad_pw = client.post(
        "/api/v1/users/me/change-password",
        headers=h1,
        json={"current_password": "WrongPassword1!", "new_password": "NovaSenhaForte99!"},
    )
    assert bad_pw.status_code == 403

    ok_pw = client.post(
        "/api/v1/users/me/change-password",
        headers=h1,
        json={"current_password": "SenhaForte123!", "new_password": "NovaSenhaForte99!"},
    )
    assert ok_pw.status_code == 200

    # Reinforced delete: wrong password rejected, correct password succeeds
    bad_del = client.delete(
        "/api/v1/users/me",
        headers=h1,
        json={"password": "SenhaForte123!", "confirmation_text": "EXCLUIR"},
    )
    assert bad_del.status_code == 403

    ok_del = client.delete(
        "/api/v1/users/me",
        headers=h1,
        json={"password": "NovaSenhaForte99!", "confirmation_text": "EXCLUIR"},
    )
    assert ok_del.status_code == 200
