from __future__ import annotations


def _bootstrap_studio(client, auth_helpers):
    admin = auth_helpers.register("admin.st@uni.edu.br", full_name="Admin Studio")
    teacher = auth_helpers.register("prof.st@uni.edu.br", full_name="Prof Studio")
    student = auth_helpers.register("aluno.st@uni.edu.br", full_name="Aluno Studio")

    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(teacher["user"]["id"], ["teacher"])

    ha = auth_helpers.auth_headers(admin["access_token"])
    ht = auth_helpers.auth_headers(teacher["access_token"])
    hs = auth_helpers.auth_headers(student["access_token"])

    subj = client.post(
        "/api/v1/builder/subjects",
        headers=ha,
        json={"title": "Cálculo I", "code": "MAT101"},
    ).get_json()
    comp = client.post(
        "/api/v1/builder/competencies",
        headers=ha,
        json={"subject_id": subj["id"], "code": "LIM", "name": "Limites", "bloom_level": "apply"},
    ).get_json()
    u1 = client.post(
        f"/api/v1/builder/subjects/{subj['id']}/units",
        headers=ha,
        json={"title": "Unidade 1"},
    ).get_json()
    u2 = client.post(
        f"/api/v1/builder/subjects/{subj['id']}/units",
        headers=ha,
        json={"title": "Unidade 2"},
    ).get_json()
    p1 = client.post(
        f"/api/v1/builder/units/{u1['id']}/learning-paths",
        headers=ha,
        json={"title": "Trilha 1"},
    ).get_json()
    m1 = client.post(
        f"/api/v1/builder/learning-paths/{p1['id']}/modules",
        headers=ha,
        json={"title": "Módulo 1"},
    ).get_json()
    m2 = client.post(
        f"/api/v1/builder/learning-paths/{p1['id']}/modules",
        headers=ha,
        json={"title": "Módulo 2"},
    ).get_json()
    l1 = client.post(
        f"/api/v1/builder/modules/{m1['id']}/lessons",
        headers=ha,
        json={"title": "Lição 1", "content_html": "<p>Introdução</p>"},
    ).get_json()
    l2 = client.post(
        f"/api/v1/builder/modules/{m1['id']}/lessons",
        headers=ha,
        json={"title": "Lição 2"},
    ).get_json()
    for lid in (l1["id"], l2["id"]):
        client.post(
            f"/api/v1/builder/lessons/{lid}/activities",
            headers=ha,
            json={
                "activity_type": "true_false",
                "prompt": "Afirmação",
                "content_payload": {"statement": "1 + 1 = 2"},
                "answer_key": {"correct": True},
                "xp_reward": 25,
            },
        )
    return {
        "admin": admin,
        "teacher": teacher,
        "student": student,
        "ha": ha,
        "ht": ht,
        "hs": hs,
        "subj": subj,
        "comp": comp,
        "u1": u1,
        "u2": u2,
        "p1": p1,
        "m1": m1,
        "m2": m2,
        "l1": l1,
        "l2": l2,
    }


def test_studio_catalog_light_tree_and_teachers(client, auth_helpers):
    env = _bootstrap_studio(client, auth_helpers)
    cat = client.get("/api/v1/builder/catalog", headers=env["ha"]).get_json()
    assert len(cat["subjects"]) == 1
    assert cat["subjects"][0]["lesson_count"] == 2
    assert cat["subjects"][0]["activity_count"] == 2

    tree = client.get(
        f"/api/v1/builder/subjects/{env['subj']['id']}?light=true", headers=env["ha"]
    ).get_json()
    l1_node = tree["units"][0]["learning_paths"][0]["modules"][0]["lessons"][0]
    assert "content_html" not in l1_node
    assert l1_node["has_content"] is True
    assert l1_node["activity_count"] == 1

    # Teachers assignment (admin only, teacher cannot assign)
    r_forbid = client.put(
        f"/api/v1/builder/subjects/{env['subj']['id']}/teachers",
        headers=env["ht"],
        json={"user_ids": [env["teacher"]["user"]["id"]]},
    )
    assert r_forbid.status_code == 403

    r_ok = client.put(
        f"/api/v1/builder/subjects/{env['subj']['id']}/teachers",
        headers=env["ha"],
        json={"user_ids": [env["teacher"]["user"]["id"]]},
    )
    assert r_ok.status_code == 200
    assert len(r_ok.get_json()["items"]) == 1


def test_lesson_prerequisites_cycle_and_student_lock(client, auth_helpers):
    env = _bootstrap_studio(client, auth_helpers)
    ha, hs = env["ha"], env["hs"]
    l1_id, l2_id = env["l1"]["id"], env["l2"]["id"]

    # Attach prerequisite l1 -> l2 and competency
    upd = client.patch(
        f"/api/v1/builder/lessons/{l2_id}",
        headers=ha,
        json={
            "prerequisite_ids": [l1_id],
            "competency_ids": [env["comp"]["id"]],
            "xp_reward": 40,
            "difficulty": "hard",
            "learning_objectives": ["Calcular limites laterais"],
        },
    )
    assert upd.status_code == 200
    body = upd.get_json()
    assert body["prerequisite_ids"] == [l1_id]
    assert body["competency_ids"] == [env["comp"]["id"]]
    assert body["xp_reward"] == 40

    # Circular prerequisite l2 -> l1 rejected
    cyc = client.patch(
        f"/api/v1/builder/lessons/{l1_id}",
        headers=ha,
        json={"prerequisite_ids": [l2_id]},
    )
    assert cyc.status_code == 422

    # Publish both lessons & subject
    for lid in (l1_id, l2_id):
        assert client.post(f"/api/v1/content/lesson/{lid}/publish", headers=ha).status_code == 200
    assert (
        client.post(f"/api/v1/content/subject/{env['subj']['id']}/publish", headers=ha).status_code
        == 200
    )

    # Student sees l2 locked and cannot start session
    stree = client.get(f"/api/v1/subjects/{env['subj']['id']}", headers=hs).get_json()
    ls_nodes = stree["units"][0]["learning_paths"][0]["modules"][0]["lessons"]
    assert ls_nodes[0]["locked"] is False
    assert ls_nodes[1]["locked"] is True
    assert ls_nodes[1]["lock_reason"] == "prerequisites"

    locked_resp = client.post("/api/v1/lesson-sessions", headers=hs, json={"lesson_id": l2_id})
    assert locked_resp.status_code == 403
    assert locked_resp.get_json()["code"] == "LESSON_LOCKED"


def test_move_and_deep_duplicate(client, auth_helpers):
    env = _bootstrap_studio(client, auth_helpers)
    ha = env["ha"]

    # Move l2 from m1 to m2
    mv = client.post(
        "/api/v1/builder/move",
        headers=ha,
        json={"entity_type": "lesson", "id": env["l2"]["id"], "new_parent_id": env["m2"]["id"]},
    )
    assert mv.status_code == 200

    # Deep duplicate u1
    dup = client.post(
        "/api/v1/builder/duplicate",
        headers=ha,
        json={"entity_type": "unit", "id": env["u1"]["id"]},
    )
    assert dup.status_code == 201
    tree = client.get(
        f"/api/v1/builder/subjects/{env['subj']['id']}?light=true", headers=ha
    ).get_json()
    assert len(tree["units"]) == 3
    cloned_unit = tree["units"][2]
    assert "(Cópia)" in cloned_unit["title"]
    assert len(cloned_unit["learning_paths"][0]["modules"][0]["lessons"]) == 1
