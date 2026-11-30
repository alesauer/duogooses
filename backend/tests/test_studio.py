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
    assert len(cloned_unit["modules"][0]["lessons"]) == 1


def test_flexible_direct_modules_and_independent_trails(client, auth_helpers):
    """Validates direct subject modules (unit optional) and non-duplicating independent trails."""
    admin_u = auth_helpers.register("flex.admin@org.edu.br", full_name="Admin Flex")
    auth_helpers.set_global_roles(admin_u["user"]["id"], ["platform_admin"])
    student_u = auth_helpers.register("flex.student@org.edu.br", full_name="Aluno Flex")
    admin = auth_helpers.auth_headers(admin_u["access_token"])
    student = auth_helpers.auth_headers(student_u["access_token"])

    # 1. Create subject & optional unit
    subj_resp = client.post(
        "/api/v1/builder/subjects",
        json={"title": "Metodologia Científica", "code": "MET101"},
        headers=admin,
    )
    assert subj_resp.status_code == 201
    subj_id = subj_resp.get_json()["id"]

    # 2. Create module DIRECTLY in subject (no unit, no trail!)
    direct_mod_resp = client.post(
        f"/api/v1/builder/subjects/{subj_id}/modules",
        json={"title": "Módulo Direto A"},
        headers=admin,
    )
    assert direct_mod_resp.status_code == 201
    direct_mod_id = direct_mod_resp.get_json()["id"]
    assert direct_mod_resp.get_json()["unit_id"] is None

    # 3. Create optional unit + module directly inside unit (no trail!)
    unit_resp = client.post(
        f"/api/v1/builder/subjects/{subj_id}/units",
        json={"title": "Unidade Opcional 1"},
        headers=admin,
    )
    assert unit_resp.status_code == 201
    unit_id = unit_resp.get_json()["id"]

    unit_mod_resp = client.post(
        f"/api/v1/builder/units/{unit_id}/modules",
        json={"title": "Módulo na Unidade"},
        headers=admin,
    )
    assert unit_mod_resp.status_code == 201
    unit_mod_id = unit_mod_resp.get_json()["id"]
    assert unit_mod_resp.get_json()["unit_id"] == unit_id

    # 4. Create lessons & activities in both modules, publish one lesson + subject
    l1_resp = client.post(
        f"/api/v1/builder/modules/{direct_mod_id}/lessons",
        json={"title": "Lição Raiz 1", "content_html": "<p>Conteúdo</p>"},
        headers=admin,
    )
    assert l1_resp.status_code == 201
    l1_id = l1_resp.get_json()["id"]

    l2_resp = client.post(
        f"/api/v1/builder/modules/{unit_mod_id}/lessons",
        json={"title": "Lição Unidade 1", "content_html": "<p>Conteúdo U</p>"},
        headers=admin,
    )
    assert l2_resp.status_code == 201
    l2_id = l2_resp.get_json()["id"]

    act_resp = client.post(
        f"/api/v1/builder/lessons/{l1_id}/activities",
        json={
            "activity_type": "true_false",
            "prompt": "Ciência exige método?",
            "content_payload": {"statement": "Ciência exige método."},
            "answer_key": {"correct": True},
            "explanation": "Sim.",
        },
        headers=admin,
    )
    assert act_resp.status_code == 201

    assert (
        client.post(f"/api/v1/content/subject/{subj_id}/publish", headers=admin).status_code == 200
    )
    assert client.post(f"/api/v1/content/lesson/{l1_id}/publish", headers=admin).status_code == 200

    # 5. Verify flexible tree includes both unit.modules and root subject.modules
    tree = client.get(f"/api/v1/builder/subjects/{subj_id}?light=true", headers=admin).get_json()
    assert len(tree["modules"]) == 1
    assert tree["modules"][0]["id"] == direct_mod_id
    assert len(tree["units"]) == 1
    assert len(tree["units"][0]["modules"]) == 1
    assert tree["units"][0]["modules"][0]["id"] == unit_mod_id

    # 6. Move direct module into unit, then move it back to subject root
    move_in = client.post(
        "/api/v1/builder/move",
        json={
            "entity_type": "module",
            "id": direct_mod_id,
            "new_parent_id": unit_id,
            "target_type": "unit",
        },
        headers=admin,
    )
    assert move_in.status_code == 200
    move_out = client.post(
        "/api/v1/builder/move",
        json={
            "entity_type": "module",
            "id": direct_mod_id,
            "new_parent_id": subj_id,
            "target_type": "subject",
        },
        headers=admin,
    )
    assert move_out.status_code == 200

    # 7. Create an independent Learning Trail referencing both a lesson and a module
    trail_resp = client.post(
        "/api/v1/builder/trails",
        json={
            "subject_id": subj_id,
            "title": "Trilha de Revisão",
            "description": "Revisão rápida para avaliação",
            "target_audience": "Iniciantes",
            "difficulty": "easy",
            "status": "published",
        },
        headers=admin,
    )
    assert trail_resp.status_code == 201
    trail_id = trail_resp.get_json()["id"]

    add_l1 = client.post(
        f"/api/v1/builder/trails/{trail_id}/items",
        json={"item_type": "lesson", "target_id": l1_id},
        headers=admin,
    )
    assert add_l1.status_code == 201
    add_m2 = client.post(
        f"/api/v1/builder/trails/{trail_id}/items",
        json={"item_type": "module", "target_id": unit_mod_id},
        headers=admin,
    )
    assert add_m2.status_code == 201
    items = add_m2.get_json()["items"]
    assert len(items) == 2

    # Duplicate reference is rejected
    dup_ref = client.post(
        f"/api/v1/builder/trails/{trail_id}/items",
        json={"item_type": "lesson", "target_id": l1_id},
        headers=admin,
    )
    assert dup_ref.status_code == 409

    # Reorder trail items
    reord = client.put(
        f"/api/v1/builder/trails/{trail_id}/items/reorder",
        json={"ordered_ids": [items[1]["id"], items[0]["id"]]},
        headers=admin,
    )
    assert reord.status_code == 200
    assert reord.get_json()["items"][0]["target_id"] == unit_mod_id

    # Updating original lesson reflects dynamically in the trail (zero duplication!)
    assert (
        client.patch(
            f"/api/v1/builder/lessons/{l1_id}",
            json={"title": "Lição Raiz Atualizada"},
            headers=admin,
        ).status_code
        == 200
    )
    trail_after = client.get(f"/api/v1/builder/trails/{trail_id}", headers=admin).get_json()
    lesson_item = next(i for i in trail_after["items"] if i["target_id"] == l1_id)
    assert lesson_item["title"] == "Lição Raiz Atualizada"

    # References endpoint detects trail usage
    refs = client.get(f"/api/v1/builder/lessons/{l1_id}/references", headers=admin).get_json()
    assert any(t["id"] == trail_id for t in refs["trails"])

    # Student trail endpoint returns ONLY published lessons (l1 is published, l2 is draft)
    st_trails = client.get(f"/api/v1/trails?subject_id={subj_id}", headers=student)
    assert st_trails.status_code == 200
    assert len(st_trails.get_json()["items"]) == 1

    st_trail_detail = client.get(f"/api/v1/trails/{trail_id}", headers=student)
    assert st_trail_detail.status_code == 200
    st_items = st_trail_detail.get_json()["items"]
    # Only the published lesson appears; the module with only a draft lesson is omitted
    assert len(st_items) == 1
    assert st_items[0]["item_type"] == "lesson"
    assert st_items[0]["lesson"]["id"] == l1_id

    # Student progress endpoint includes lessons in direct root modules (no unit/path!)
    st_prog = client.get("/api/v1/progress/me", headers=student)
    assert st_prog.status_code == 200
    assert l1_id in st_prog.get_json()["lessons"]

    # Deleting the trail NEVER deletes referenced modules or lessons!
    del_trail = client.delete(f"/api/v1/builder/trails/{trail_id}", headers=admin)
    assert del_trail.status_code == 200
    assert client.get(f"/api/v1/builder/lessons/{l1_id}", headers=admin).status_code == 200
    assert client.get(f"/api/v1/builder/lessons/{l2_id}", headers=admin).status_code == 200

    # Student starts a session on l1, then admin deletes the subject cleanly (no FK 500 error)
    sess = client.post("/api/v1/lesson-sessions", headers=student, json={"lesson_id": l1_id})
    assert sess.status_code in (200, 201)
    del_subj = client.delete(f"/api/v1/builder/subjects/{subj_id}", headers=admin)
    assert del_subj.status_code == 200


def test_course_hierarchy_teachers_multi_discipline_trails_and_safety(client, auth_helpers):
    """Validates Course-first hierarchy, teachers, multi-discipline trails & delete safety."""
    admin_u = auth_helpers.register("course.admin@org.edu.br", full_name="Admin Curso")
    auth_helpers.set_global_roles(admin_u["user"]["id"], ["platform_admin"])
    prof_u = auth_helpers.register("course.prof@org.edu.br", full_name="Prof Curso")
    auth_helpers.set_global_roles(prof_u["user"]["id"], ["teacher"])
    admin = auth_helpers.auth_headers(admin_u["access_token"])

    # 1. Create two courses (institution optional!)
    c1 = client.post(
        "/api/v1/builder/degree-programs",
        headers=admin,
        json={
            "title": "Sistemas de Informação",
            "code": "SI",
            "description": "Bacharelado em SI",
            "image_url": "https://example.com/si.png",
            "status": "published",
        },
    )
    assert c1.status_code == 201
    c1_id = c1.get_json()["id"]
    assert c1.get_json()["image_url"] == "https://example.com/si.png"

    c2 = client.post(
        "/api/v1/builder/degree-programs",
        headers=admin,
        json={"title": "Direito", "code": "DIR"},
    )
    assert c2.status_code == 201
    c2_id = c2.get_json()["id"]

    # 2. Create 2 disciplines inside Course 1 and 1 inside Course 2
    s1 = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "Engenharia de Software", "code": "ESW", "degree_program_id": c1_id},
    ).get_json()
    s2 = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "Banco de Dados", "code": "BD", "degree_program_id": c1_id},
    ).get_json()
    s_other = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "Direito Civil", "code": "DC", "degree_program_id": c2_id},
    ).get_json()

    m1 = client.post(
        f"/api/v1/builder/subjects/{s1['id']}/modules", headers=admin, json={"title": "M1 ESW"}
    ).get_json()
    m2 = client.post(
        f"/api/v1/builder/subjects/{s2['id']}/modules", headers=admin, json={"title": "M1 BD"}
    ).get_json()
    m_other = client.post(
        f"/api/v1/builder/subjects/{s_other['id']}/modules", headers=admin, json={"title": "M1 DC"}
    ).get_json()
    l1 = client.post(
        f"/api/v1/builder/modules/{m1['id']}/lessons", headers=admin, json={"title": "Requisitos"}
    ).get_json()

    # 3. Assign teacher at Course level and Subject level
    t_resp = client.put(
        f"/api/v1/builder/degree-programs/{c1_id}/teachers",
        headers=admin,
        json={"user_ids": [prof_u["user"]["id"]]},
    )
    assert t_resp.status_code == 200
    assert len(t_resp.get_json()["items"]) == 1

    # 4. Verify catalog rollups on Course 1
    cat = client.get("/api/v1/builder/catalog", headers=admin).get_json()
    c1_cat = next(d for d in cat["degree_programs"] if d["id"] == c1_id)
    assert c1_cat["subject_count"] == 2
    assert c1_cat["module_count"] == 2
    assert c1_cat["lesson_count"] == 1
    assert len(c1_cat["teachers"]) == 1

    # 5. Course-wide trail combining content from BOTH disciplines of Course 1
    opts = client.get(
        f"/api/v1/builder/degree-programs/{c1_id}/content-options", headers=admin
    ).get_json()
    assert len(opts["subjects"]) == 2

    trail = client.post(
        "/api/v1/builder/trails",
        headers=admin,
        json={"degree_program_id": c1_id, "title": "Trilha Full-Stack SI"},
    )
    assert trail.status_code == 201
    trail_id = trail.get_json()["id"]

    assert (
        client.post(
            f"/api/v1/builder/trails/{trail_id}/items",
            headers=admin,
            json={"item_type": "lesson", "target_id": l1["id"]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/builder/trails/{trail_id}/items",
            headers=admin,
            json={"item_type": "module", "target_id": m2["id"]},
        ).status_code
        == 201
    )
    # Cross-course module is rejected
    bad_item = client.post(
        f"/api/v1/builder/trails/{trail_id}/items",
        headers=admin,
        json={"item_type": "module", "target_id": m_other["id"]},
    )
    assert bad_item.status_code == 422

    # 6. Duplicate course
    dup = client.post(
        "/api/v1/builder/duplicate",
        headers=admin,
        json={"entity_type": "degree_program", "id": c1_id},
    )
    assert dup.status_code == 201
    assert "(Cópia)" in dup.get_json()["title"]

    # 7. Delete safety: course with disciplines cannot be deleted directly (409)
    del_blocked = client.delete(f"/api/v1/builder/degree-programs/{c1_id}", headers=admin)
    assert del_blocked.status_code == 409
    assert del_blocked.get_json()["code"] == "COURSE_HAS_SUBJECTS"

    # Empty course CAN be deleted cleanly
    client.delete(f"/api/v1/builder/subjects/{s_other['id']}", headers=admin)
    del_ok = client.delete(f"/api/v1/builder/degree-programs/{c2_id}", headers=admin)
    assert del_ok.status_code == 200

    # Course with linked disciplines CAN be deleted when explicitly confirmed with ?force=true
    del_force = client.delete(f"/api/v1/builder/degree-programs/{c1_id}?force=true", headers=admin)
    assert del_force.status_code == 200
    cat_after = client.get("/api/v1/builder/catalog", headers=admin).get_json()
    assert not any(d["id"] == c1_id for d in cat_after["degree_programs"])
    assert not any(s["id"] in {s1["id"], s2["id"]} for s in cat_after["subjects"])


def test_studio_refinements_autosave_conflict_duplicate_validation_versions_and_module_publish(
    client, auth_helpers
):
    """Covers Phases 1-6 refinements:
    - Mutually exclusive catalog subject counts + trail metrics & subject referenced-trails
    - Optimistic concurrency 409 VERSION_CONFLICT via expected_updated_at
    - Module duplication with content vs. structure-only (include_content=False)
    - Pre-publish validation issues, immutable lesson version history, and module publish
    """
    admin_u = auth_helpers.register("refine.admin@duogooses.edu.br", "Admin Refinamento")
    auth_helpers.set_global_roles(admin_u["user"]["id"], ["platform_admin"])
    admin = auth_helpers.auth_headers(admin_u["access_token"])

    # 1. Course with 1 published + 1 draft + 1 archived discipline -> mutually exclusive rollups
    course = client.post(
        "/api/v1/builder/degree-programs",
        headers=admin,
        json={"title": "Engenharia de Dados", "code": "ED", "status": "published"},
    ).get_json()
    cid = course["id"]

    s_pub = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "SQL Avançado", "code": "SQL1", "degree_program_id": cid},
    ).get_json()
    client.post(f"/api/v1/content/subject/{s_pub['id']}/publish", headers=admin)

    s_draft = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "ETL Moderno", "code": "ETL1", "degree_program_id": cid},
    ).get_json()
    assert s_draft["status"] == "draft"

    s_arch = client.post(
        "/api/v1/builder/subjects",
        headers=admin,
        json={"title": "Legado BI", "code": "BI0", "degree_program_id": cid},
    ).get_json()
    client.post(f"/api/v1/content/subject/{s_arch['id']}/archive", headers=admin)

    cat = client.get("/api/v1/builder/catalog", headers=admin).get_json()
    c_item = next(d for d in cat["degree_programs"] if d["id"] == cid)
    assert c_item["subject_count"] == 3
    assert c_item["published_subject_count"] == 1
    assert c_item["archived_subject_count"] == 1

    # 2. Module with 2 lessons (1 ready with activity, 1 incomplete without activity)
    mod = client.post(
        f"/api/v1/builder/subjects/{s_pub['id']}/modules",
        headers=admin,
        json={"title": "Modelagem Relacional"},
    ).get_json()

    l_ready = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=admin,
        json={
            "title": "Normalização 1FN-3FN",
            "summary": "Formas normais",
            "objective": "Normalizar tabelas",
            "content_html": "<p>Conteúdo sobre normalização.</p>",
            "estimated_minutes": 12,
        },
    ).get_json()
    l_empty = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=admin,
        json={"title": "Rascunho sem atividade", "estimated_minutes": 5},
    ).get_json()

    act_resp = client.post(
        f"/api/v1/builder/lessons/{l_ready['id']}/activities",
        headers=admin,
        json={
            "activity_type": "true_false",
            "prompt": "A 1FN elimina atributos multivalorados.",
            "content_payload": {"statement": "A 1FN elimina atributos multivalorados."},
            "answer_key": {"correct": True},
        },
    )
    assert act_resp.status_code == 201

    # 3. Course trail referencing module -> check enriched metrics & subject referenced-trails
    trail = client.post(
        "/api/v1/builder/trails",
        headers=admin,
        json={"degree_program_id": cid, "title": "Trilha SQL Essencial"},
    ).get_json()
    client.post(
        f"/api/v1/builder/trails/{trail['id']}/items",
        headers=admin,
        json={"item_type": "module", "target_id": mod["id"]},
    )
    trails_list = client.get(
        f"/api/v1/builder/trails?degree_program_id={cid}", headers=admin
    ).get_json()["items"]
    assert trails_list[0]["subject_count"] == 1
    assert trails_list[0]["module_count"] == 1
    assert trails_list[0]["lesson_count"] == 2
    assert trails_list[0]["estimated_minutes"] == 17

    ref_trails = client.get(
        f"/api/v1/builder/subjects/{s_pub['id']}/referenced-trails", headers=admin
    )
    assert ref_trails.status_code == 200
    assert any(t["id"] == trail["id"] for t in ref_trails.get_json()["items"])

    # 4. Optimistic concurrency conflict (409 VERSION_CONFLICT)
    conflict = client.patch(
        f"/api/v1/builder/lessons/{l_ready['id']}",
        headers=admin,
        json={
            "title": "Tentativa defasada",
            "expected_updated_at": "2020-01-01T00:00:00Z",
        },
    )
    assert conflict.status_code == 409
    assert conflict.get_json()["code"] == "VERSION_CONFLICT"
    assert "server_updated_at" in conflict.get_json()["details"]

    # 5. Module duplication: structure-only vs. with content
    dup_struct = client.post(
        "/api/v1/builder/duplicate",
        headers=admin,
        json={"entity_type": "module", "id": mod["id"], "include_content": False},
    )
    assert dup_struct.status_code == 201
    dup_struct_id = dup_struct.get_json()["id"]

    dup_full = client.post(
        "/api/v1/builder/duplicate",
        headers=admin,
        json={"entity_type": "module", "id": mod["id"], "include_content": True},
    )
    assert dup_full.status_code == 201
    dup_full_id = dup_full.get_json()["id"]

    tree_full = client.get(f"/api/v1/builder/subjects/{s_pub['id']}", headers=admin).get_json()
    mods_by_id = {m["id"]: m for m in tree_full["modules"]}
    struct_lessons = mods_by_id[dup_struct_id]["lessons"]
    full_lessons = mods_by_id[dup_full_id]["lessons"]
    assert len(struct_lessons) == 2
    assert struct_lessons[0]["title"] == "Normalização 1FN-3FN"
    assert struct_lessons[0]["content_html"] == ""
    assert len(struct_lessons[0]["activities"]) == 0
    assert len(full_lessons[0]["activities"]) == 1
    assert "normalização" in full_lessons[0]["content_html"]

    # 6. Pre-publish validation on incomplete lesson vs. ready lesson
    val_bad = client.get(f"/api/v1/builder/lessons/{l_empty['id']}/validation", headers=admin)
    assert val_bad.status_code == 200
    assert val_bad.get_json()["valid"] is False
    assert len(val_bad.get_json()["issues"]) >= 1

    pub_bad = client.post(f"/api/v1/content/lesson/{l_empty['id']}/publish", headers=admin)
    assert pub_bad.status_code == 422
    assert len(pub_bad.get_json()["details"]["issues"]) >= 1

    # 7. Explicit module publish: publishes ready lesson, skips incomplete lesson cleanly
    mod_pub = client.post(f"/api/v1/builder/modules/{mod['id']}/publish", headers=admin)
    assert mod_pub.status_code == 200
    mp = mod_pub.get_json()
    assert mp["published_count"] == 1
    assert mp["skipped_count"] == 1
    assert l_ready["id"] in mp["published_lesson_ids"]
    assert mp["skipped"][0]["lesson_id"] == l_empty["id"]

    # 8. Edit published lesson and republish -> version history preserves v1 & v2
    client.patch(
        f"/api/v1/builder/lessons/{l_ready['id']}",
        headers=admin,
        json={"title": "Normalização 1FN-3FN (v2)"},
    )
    vers_before = client.get(
        f"/api/v1/builder/lessons/{l_ready['id']}/versions", headers=admin
    ).get_json()
    assert vers_before["current_version"] == 1
    assert vers_before["has_unpublished_changes"] is True
    assert len(vers_before["versions"]) == 1

    pub_v2 = client.post(f"/api/v1/content/lesson/{l_ready['id']}/publish", headers=admin)
    assert pub_v2.status_code == 200
    assert pub_v2.get_json()["version_number"] == 2

    vers_after = client.get(
        f"/api/v1/builder/lessons/{l_ready['id']}/versions", headers=admin
    ).get_json()
    assert len(vers_after["versions"]) == 2
    assert vers_after["versions"][0]["version_number"] == 2
    assert vers_after["versions"][0]["is_current"] is True
    assert vers_after["versions"][1]["version_number"] == 1
    assert vers_after["versions"][1]["is_current"] is False

    # 9. Module visual identity (emoji, preset illustration, image URL) & validation
    bad_vis = client.patch(
        f"/api/v1/builder/modules/{mod['id']}",
        headers=admin,
        json={"image_url": "javascript:alert(1)"},
    )
    assert bad_vis.status_code == 422

    ok_vis = client.patch(
        f"/api/v1/builder/modules/{mod['id']}",
        headers=admin,
        json={"emoji": "", "illustration_key": "goose-qa", "image_url": ""},
    )
    assert ok_vis.status_code == 200
    assert ok_vis.get_json()["illustration_key"] == "goose-qa"

    tree_vis = client.get(f"/api/v1/builder/subjects/{s_pub['id']}", headers=admin).get_json()
    mod_out = next(m for m in tree_vis["modules"] if m["id"] == mod["id"])
    assert mod_out["illustration_key"] == "goose-qa"
