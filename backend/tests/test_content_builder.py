from __future__ import annotations


def test_empty_platform_to_full_content_builder_editorial_and_security(client, auth_helpers):
    """Validates generic empty start, full Content Builder, editorial flow, reorder,
    duplication, import/export, and Critical Case #4 (no answer_key leaked to students)."""
    admin = auth_helpers.register("admin.cb@uni.edu.br", full_name="Admin CB")
    teacher = auth_helpers.register("prof.cb@uni.edu.br", full_name="Prof CB")
    student = auth_helpers.register("aluno.cb@uni.edu.br", full_name="Aluno CB")

    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    auth_helpers.set_global_roles(teacher["user"]["id"], ["teacher"])

    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_teacher = auth_helpers.auth_headers(teacher["access_token"])
    h_student = auth_helpers.auth_headers(student["access_token"])

    # Platform starts completely empty of subjects
    empty_catalog = client.get("/api/v1/subjects", headers=h_student).get_json()
    assert empty_catalog["items"] == []

    # Student cannot access Content Builder
    assert (
        client.post("/api/v1/builder/subjects", headers=h_student, json={"title": "X"}).status_code
        == 403
    )

    # Create full hierarchy through API (zero hardcoded subjects!)
    dp = client.post(
        "/api/v1/builder/degree-programs",
        headers=h_admin,
        json={"title": "Bacharelado Exemplo", "code": "BEX"},
    )
    assert dp.status_code == 201
    dp_id = dp.get_json()["id"]

    subj = client.post(
        "/api/v1/builder/subjects",
        headers=h_teacher,
        json={
            "title": "Metodologia Científica",
            "code": "MET101",
            "degree_program_id": dp_id,
            "description": "Fundamentos de pesquisa acadêmica.",
        },
    )
    assert subj.status_code == 201
    subject_id = subj.get_json()["id"]

    comp = client.post(
        "/api/v1/builder/competencies",
        headers=h_teacher,
        json={
            "subject_id": subject_id,
            "code": "COMP-HIP",
            "name": "Formular hipóteses",
            "bloom_level": "apply",
        },
    )
    assert comp.status_code == 201
    comp_id = comp.get_json()["id"]

    unit = client.post(
        f"/api/v1/builder/subjects/{subject_id}/units",
        headers=h_teacher,
        json={"title": "Unidade 1 — Método"},
    ).get_json()
    path = client.post(
        f"/api/v1/builder/units/{unit['id']}/learning-paths",
        headers=h_teacher,
        json={"title": "Trilha Inicial"},
    ).get_json()
    mod = client.post(
        f"/api/v1/builder/learning-paths/{path['id']}/modules",
        headers=h_teacher,
        json={"title": "Módulo 1"},
    ).get_json()
    lesson = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=h_teacher,
        json={
            "title": "Lição 1 — Hipótese e Evidência",
            "objective": "Distinguir hipótese testável de opinião.",
            "content_html": "<p>Uma hipótese precisa ser <strong>falseável</strong>.</p>",
        },
    ).get_json()
    lesson_id = lesson["id"]

    activities_specs = [
        {
            "activity_type": "multiple_choice",
            "prompt": "Qual característica define uma boa hipótese científica?",
            "difficulty": "easy",
            "competency_id": comp_id,
            "content_payload": {
                "options": [
                    {"id": "a", "text": "Ser falseável e testável"},
                    {"id": "b", "text": "Ser uma opinião popular"},
                ],
                "multi_select": False,
            },
            "answer_key": {"correct_option_ids": ["a"]},
            "explanation": (
                "Segundo Popper, hipóteses científicas precisam permitir refutação empírica."
            ),
        },
        {
            "activity_type": "true_false",
            "prompt": "Avalie a afirmação:",
            "difficulty": "easy",
            "content_payload": {"statement": "Correlação sempre implica causalidade."},
            "answer_key": {"correct": False},
            "explanation": "Correlação estatística não garante relação causal direta.",
        },
        {
            "activity_type": "matching",
            "prompt": "Associe cada etapa ao seu papel:",
            "difficulty": "medium",
            "content_payload": {
                "left_items": [
                    {"id": "l1", "text": "Problema"},
                    {"id": "l2", "text": "Experimento"},
                ],
                "right_items": [
                    {"id": "r1", "text": "Pergunta norteadora"},
                    {"id": "r2", "text": "Teste controlado"},
                ],
            },
            "answer_key": {"pairs": {"l1": "r1", "l2": "r2"}},
            "explanation": "O problema define a pergunta e o experimento testa a hipótese.",
        },
        {
            "activity_type": "ordering",
            "prompt": "Ordene as etapas do método científico:",
            "difficulty": "medium",
            "content_payload": {
                "items": [
                    {"id": "i1", "text": "Observação"},
                    {"id": "i2", "text": "Hipótese"},
                    {"id": "i3", "text": "Experimento"},
                ]
            },
            "answer_key": {"correct_order": ["i1", "i2", "i3"]},
            "explanation": "Parte-se da observação para formular e testar a hipótese.",
        },
        {
            "activity_type": "flashcard",
            "prompt": "Revise o conceito:",
            "difficulty": "easy",
            "content_payload": {"front": "Grupo controle", "hint": "Comparação experimental"},
            "answer_key": {"back": "Grupo de referência sem a intervenção testada."},
            "explanation": "Permite isolar o efeito da variável independente.",
        },
        {
            "activity_type": "fill_blank",
            "prompt": "Complete a definição:",
            "difficulty": "hard",
            "content_payload": {
                "template": "A variável manipulada pelo pesquisador é chamada de variável {{b1}}.",
                "blanks": [{"id": "b1", "placeholder": "tipo de variável"}],
            },
            "answer_key": {"accepted_answers": {"b1": ["independente"]}},
            "explanation": (
                "A variável independente é manipulada para observar efeitos na dependente."
            ),
        },
    ]

    created_activity_ids = []
    for spec in activities_specs:
        r = client.post(
            f"/api/v1/builder/lessons/{lesson_id}/activities",
            headers=h_teacher,
            json=spec,
        )
        assert r.status_code == 201, r.get_json()
        created_activity_ids.append(r.get_json()["id"])

    # Drag-and-drop reorder activities
    reordered_ids = [created_activity_ids[1], created_activity_ids[0], *created_activity_ids[2:]]
    r_reorder = client.post(
        "/api/v1/builder/reorder",
        headers=h_teacher,
        json={"entity_type": "activity", "parent_id": lesson_id, "ordered_ids": reordered_ids},
    )
    assert r_reorder.status_code == 200
    assert r_reorder.get_json()["reordered"][0]["id"] == created_activity_ids[1]

    # Preview before publish works for teacher (not student) and NEVER exposes answer_key
    assert (
        client.get(f"/api/v1/lessons/{lesson_id}?preview=true", headers=h_student).status_code
        == 403
    )
    preview = client.get(f"/api/v1/lessons/{lesson_id}?preview=true", headers=h_teacher)
    assert preview.status_code == 200
    for act in preview.get_json()["activities"]:
        assert "answer_key" not in act

    # Draft lesson is NOT visible to student yet
    assert client.get(f"/api/v1/lessons/{lesson_id}", headers=h_student).status_code == 404

    # Editorial workflow: teacher submits -> cannot publish directly -> admin approves & publishes
    assert (
        client.post(
            f"/api/v1/content/lesson/{lesson_id}/submit-review", headers=h_teacher
        ).status_code
        == 200
    )
    assert (
        client.post(f"/api/v1/content/lesson/{lesson_id}/publish", headers=h_teacher).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/content/lesson/{lesson_id}/approve",
            headers=h_admin,
            json={"note": "Aprovado"},
        ).status_code
        == 200
    )
    pub = client.post(f"/api/v1/content/lesson/{lesson_id}/publish", headers=h_admin)
    assert pub.status_code == 200
    assert pub.get_json()["version_number"] == 1

    # Publish subject so student catalog surfaces it
    assert (
        client.post(f"/api/v1/content/subject/{subject_id}/publish", headers=h_admin).status_code
        == 200
    )

    # Student fetches published lesson -> Critical Case #4: NO answer_key anywhere in payload!
    student_lesson = client.get(f"/api/v1/lessons/{lesson_id}", headers=h_student)
    assert student_lesson.status_code == 200
    sl_data = student_lesson.get_json()
    assert sl_data["version_number"] == 1
    assert len(sl_data["activities"]) == 6
    for act in sl_data["activities"]:
        assert "answer_key" not in act
        assert "correct_option_ids" not in str(act)
        assert "correct_order" not in str(act)
        assert "accepted_answers" not in str(act)

    # Duplicate lesson creates independent draft
    dup = client.post(
        "/api/v1/builder/duplicate",
        headers=h_teacher,
        json={"entity_type": "lesson", "id": lesson_id},
    )
    assert dup.status_code == 201
    assert dup.get_json()["status"] == "draft"
    assert len(dup.get_json()["activities"]) == 6

    # Export & Import round-trip
    exported = client.get(f"/api/v1/builder/subjects/{subject_id}/export", headers=h_teacher)
    assert exported.status_code == 200
    imported = client.post(
        "/api/v1/builder/subjects/import", headers=h_admin, json=exported.get_json()
    )
    assert imported.status_code == 201
    assert imported.get_json()["id"] != subject_id
    assert len(imported.get_json()["units"]) == 1


def test_content_tenant_isolation(client, auth_helpers):
    """Org A author cannot view, edit, or publish Org B private content."""
    admin_a = auth_helpers.register("cb.a@orga.edu.br")
    admin_b = auth_helpers.register("cb.b@orgb.edu.br")
    auth_helpers.set_global_roles(admin_a["user"]["id"], ["org_admin"])
    auth_helpers.set_global_roles(admin_b["user"]["id"], ["org_admin"])
    ha = auth_helpers.auth_headers(admin_a["access_token"])
    hb = auth_helpers.auth_headers(admin_b["access_token"])

    org_b = client.post(
        "/api/v1/organizations", headers=hb, json={"name": "Faculdade B"}
    ).get_json()
    subj_b = client.post(
        "/api/v1/builder/subjects",
        headers=hb,
        json={"title": "Disciplina Exclusiva B", "organization_id": org_b["id"]},
    ).get_json()

    assert client.get(f"/api/v1/builder/subjects/{subj_b['id']}", headers=ha).status_code == 403
    assert (
        client.patch(
            f"/api/v1/builder/subjects/{subj_b['id']}", headers=ha, json={"title": "X"}
        ).status_code
        == 403
    )
