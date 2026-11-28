from __future__ import annotations


def test_register_login_and_profile_preferences(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ana@uni.edu.br",
            "password": "Password123!",
            "full_name": "Ana Estudante",
            "timezone": "America/Sao_Paulo",
        },
        headers={"X-Client-Platform": "api-test"},
    )
    assert reg.status_code == 201
    body = reg.get_json()
    assert body["user"]["roles"] == ["student"]
    headers = {"Authorization": f"Bearer {body['access_token']}"}

    me = client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200
    assert me.get_json()["email"] == "ana@uni.edu.br"

    patch = client.patch(
        "/api/v1/users/me",
        json={"full_name": "Ana Silva", "daily_goal_xp": 80, "timezone": "UTC"},
        headers=headers,
    )
    assert patch.status_code == 200
    assert patch.get_json()["daily_goal_xp"] == 80
    assert patch.get_json()["timezone"] == "UTC"

    pref_patch = client.patch(
        "/api/v1/users/me/preferences",
        json={"reduced_motion": True, "sound_effects": False},
        headers=headers,
    )
    assert pref_patch.status_code == 200
    assert pref_patch.get_json()["preferences"]["reduced_motion"] is True


def test_refresh_rotation_and_reuse_detection_revokes_family(client, create_user):
    """Critical Test #7: Revoked/reused refresh token cannot be reused and revokes family."""
    create_user("rot@uni.edu.br")
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "rot@uni.edu.br", "password": "StrongPass123!"},
        headers={"X-Client-Platform": "api-test"},
    )
    assert login_res.status_code == 200
    refresh_1 = login_res.get_json()["refresh_token"]

    # Rotate once: succeeds
    rot1 = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_1},
        headers={"X-Client-Platform": "api-test"},
    )
    assert rot1.status_code == 200
    refresh_2 = rot1.get_json()["refresh_token"]
    assert refresh_2 != refresh_1

    # Reuse old refresh_1 -> MUST fail with TOKEN_REUSE_DETECTED and revoke refresh_2 too!
    reuse = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_1},
        headers={"X-Client-Platform": "api-test"},
    )
    assert reuse.status_code == 401
    assert reuse.get_json()["code"] == "TOKEN_REUSE_DETECTED"

    # Now refresh_2 from the compromised family must also fail!
    after_compromise = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_2},
        headers={"X-Client-Platform": "api-test"},
    )
    assert after_compromise.status_code == 401


def test_logout_revokes_refresh_token(client, create_user):
    create_user("logout@uni.edu.br")
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "logout@uni.edu.br", "password": "StrongPass123!"},
        headers={"X-Client-Platform": "api-test"},
    )
    refresh_tok = login_res.get_json()["refresh_token"]
    access_tok = login_res.get_json()["access_token"]

    out = client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": refresh_tok},
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    assert out.status_code == 200

    retry = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_tok})
    assert retry.status_code == 401


def test_password_reset_flow_and_session_invalidation(client, create_user):
    create_user("reset@uni.edu.br")
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@uni.edu.br", "password": "StrongPass123!"},
        headers={"X-Client-Platform": "api-test"},
    )
    old_refresh = login_res.get_json()["refresh_token"]

    forgot = client.post("/api/v1/auth/password/forgot", json={"email": "reset@uni.edu.br"})
    assert forgot.status_code == 202
    debug_token = forgot.get_json()["debug_reset_token"]

    reset = client.post(
        "/api/v1/auth/password/reset",
        json={"token": debug_token, "new_password": "BrandNewPassword99!"},
    )
    assert reset.status_code == 200

    # Old refresh token must be revoked after password reset
    old_try = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert old_try.status_code == 401

    # Old password fails, new password succeeds
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@uni.edu.br", "password": "StrongPass123!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@uni.edu.br", "password": "BrandNewPassword99!"},
    )
    assert good_login.status_code == 200


def test_cross_tenant_isolation_and_rbac(client, create_user, auth_headers):
    """Critical Test #1: User in Organization A cannot read or mutate Organization B."""
    create_user("admin_a@orga.edu", roles=("org_admin",))
    create_user("admin_b@orgb.edu", roles=("org_admin",))
    create_user("student_a@orga.edu", roles=("student",))

    headers_a, _ = auth_headers("admin_a@orga.edu")
    headers_b, _ = auth_headers("admin_b@orgb.edu")
    headers_student, _ = auth_headers("student_a@orga.edu")

    # Student cannot access platform admin endpoint or create organization
    assert client.get("/api/v1/admin/users", headers=headers_student).status_code == 403
    assert (
        client.post(
            "/api/v1/organizations", json={"name": "Rogue Org"}, headers=headers_student
        ).status_code
        == 403
    )

    # Admin A creates Org A; Admin B creates Org B
    org_a = client.post(
        "/api/v1/organizations", json={"name": "Universidade A"}, headers=headers_a
    )
    assert org_a.status_code == 201
    org_a_id = org_a.get_json()["id"]

    org_b = client.post(
        "/api/v1/organizations", json={"name": "Universidade B"}, headers=headers_b
    )
    assert org_b.status_code == 201
    org_b_id = org_b.get_json()["id"]

    # Admin A creates class in Org A and enrolls student_a
    cls_a = client.post(
        f"/api/v1/organizations/{org_a_id}/classes",
        json={"name": "Turma 1", "code": "T1-2026"},
        headers=headers_a,
    )
    assert cls_a.status_code == 201
    cls_a_id = cls_a.get_json()["id"]

    enr = client.post(
        f"/api/v1/organizations/{org_a_id}/classes/{cls_a_id}/enrollments",
        json={"email": "student_a@orga.edu"},
        headers=headers_a,
    )
    assert enr.status_code == 201

    # Admin B MUST NOT read, update, list members, list classes, enroll, or read audit logs of Org A
    assert client.get(f"/api/v1/organizations/{org_a_id}", headers=headers_b).status_code == 403
    assert (
        client.patch(
            f"/api/v1/organizations/{org_a_id}",
            json={"name": "Hacked"},
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/organizations/{org_a_id}/members", headers=headers_b).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/organizations/{org_a_id}/classes", headers=headers_b).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/organizations/{org_a_id}/classes/{cls_a_id}/enrollments",
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/audit-logs?organization_id={org_a_id}", headers=headers_b).status_code
        == 403
    )

    # Org list for Admin B contains ONLY Org B
    orgs_for_b = client.get("/api/v1/organizations", headers=headers_b).get_json()["items"]
    assert [o["id"] for o in orgs_for_b] == [org_b_id]


def test_lgpd_export_and_account_anonymization(client, create_user, auth_headers):
    create_user("lgpd@uni.edu.br", full_name="Maria LGPD")
    headers, _ = auth_headers("lgpd@uni.edu.br")

    exp = client.get("/api/v1/users/me/export", headers=headers)
    assert exp.status_code == 200
    assert exp.get_json()["profile"]["email"] == "lgpd@uni.edu.br"

    dele = client.delete("/api/v1/users/me", headers=headers)
    assert dele.status_code == 200

    # Cannot login or use token anymore after anonymization
    assert client.get("/api/v1/users/me", headers=headers).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "lgpd@uni.edu.br", "password": "StrongPass123!"},
        ).status_code
        == 401
    )
