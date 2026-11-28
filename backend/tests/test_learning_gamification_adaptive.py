from __future__ import annotations

from datetime import UTC, datetime


def _create_published_lesson_with_all_types(client, h_admin):
    subj = client.post(
        "/api/v1/builder/subjects",
        headers=h_admin,
        json={"title": "Cálculo Demonstrativo", "code": "CALC01"},
    ).get_json()
    comp = client.post(
        "/api/v1/builder/competencies",
        headers=h_admin,
        json={
            "subject_id": subj["id"],
            "code": "DER-1",
            "name": "Compreender derivadas básicas",
            "bloom_level": "apply",
        },
    ).get_json()
    unit = client.post(
        f"/api/v1/builder/subjects/{subj['id']}/units",
        headers=h_admin,
        json={"title": "Unidade 1"},
    ).get_json()
    path = client.post(
        f"/api/v1/builder/units/{unit['id']}/learning-paths",
        headers=h_admin,
        json={"title": "Trilha 1"},
    ).get_json()
    mod = client.post(
        f"/api/v1/builder/learning-paths/{path['id']}/modules",
        headers=h_admin,
        json={"title": "Módulo 1"},
    ).get_json()
    lesson = client.post(
        f"/api/v1/builder/modules/{mod['id']}/lessons",
        headers=h_admin,
        json={"title": "Lição Derivadas", "objective": "Aplicar regra da potência"},
    ).get_json()

    activities = [
        {
            "competency_id": comp["id"],
            "activity_type": "multiple_choice",
            "difficulty": "easy",
            "prompt": "Qual a derivada de x^2?",
            "content_payload": {
                "options": [{"id": "a", "text": "2x"}, {"id": "b", "text": "x"}],
                "multi_select": False,
            },
            "answer_key": {"correct_option_ids": ["a"]},
            "explanation": "Pela regra da potência, d/dx(x^n) = n*x^(n-1).",
        },
        {
            "competency_id": comp["id"],
            "activity_type": "true_false",
            "difficulty": "easy",
            "prompt": "Avalie:",
            "content_payload": {"statement": "A derivada de uma constante é zero."},
            "answer_key": {"correct": True},
            "explanation": "Funções constantes têm taxa de variação nula.",
        },
        {
            "competency_id": comp["id"],
            "activity_type": "matching",
            "difficulty": "medium",
            "prompt": "Associe:",
            "content_payload": {
                "left_items": [{"id": "l1", "text": "x^3"}, {"id": "l2", "text": "5x"}],
                "right_items": [{"id": "r1", "text": "3x^2"}, {"id": "r2", "text": "5"}],
            },
            "answer_key": {"pairs": {"l1": "r1", "l2": "r2"}},
            "explanation": "Aplique a regra da potência termo a termo.",
        },
        {
            "competency_id": comp["id"],
            "activity_type": "ordering",
            "difficulty": "medium",
            "prompt": "Ordene por grau crescente:",
            "content_payload": {
                "items": [
                    {"id": "o1", "text": "constante"},
                    {"id": "o2", "text": "linear"},
                    {"id": "o3", "text": "quadrática"},
                ]
            },
            "answer_key": {"correct_order": ["o1", "o2", "o3"]},
            "explanation": "Graus 0, 1 e 2.",
        },
        {
            "competency_id": comp["id"],
            "activity_type": "flashcard",
            "difficulty": "easy",
            "prompt": "Flashcard:",
            "content_payload": {"front": "Taxa de variação instantânea", "hint": "Limite"},
            "answer_key": {"back": "Derivada no ponto"},
            "explanation": "Interpretação geométrica da derivada.",
        },
        {
            "competency_id": comp["id"],
            "activity_type": "fill_blank",
            "difficulty": "hard",
            "prompt": "Complete:",
            "content_payload": {
                "template": "A derivada mede a inclinação da reta {{b1}}.",
                "blanks": [{"id": "b1", "placeholder": "tipo de reta"}],
            },
            "answer_key": {"accepted_answers": {"b1": ["tangente"]}},
            "explanation": "A reta tangente aproxima a curva localmente.",
        },
    ]
    for a in activities:
        r = client.post(
            f"/api/v1/builder/lessons/{lesson['id']}/activities", headers=h_admin, json=a
        )
        assert r.status_code == 201

    assert (
        client.post(f"/api/v1/content/lesson/{lesson['id']}/publish", headers=h_admin).status_code
        == 200
    )
    assert (
        client.post(f"/api/v1/content/subject/{subj['id']}/publish", headers=h_admin).status_code
        == 200
    )
    return subj, comp, lesson


def test_full_learning_flow_idempotency_xp_security_mastery_and_versioning(client, auth_helpers):
    """Covers Critical Cases #2 (client cannot manipulate XP), #3 (no duplicate XP on replay),
    #8 (version preserved in attempt), ADR-005 (XP != mastery), and spaced repetition."""
    admin = auth_helpers.register("admin.lrn@uni.edu.br")
    student = auth_helpers.register("aluno.lrn@uni.edu.br")
    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_student = auth_helpers.auth_headers(student["access_token"])

    _subj, comp, lesson = _create_published_lesson_with_all_types(client, h_admin)

    # Start lesson session
    s1 = client.post("/api/v1/lesson-sessions", headers=h_student, json={"lesson_id": lesson["id"]})
    assert s1.status_code == 201
    s1_data = s1.get_json()
    session_id = s1_data["session"]["id"]
    acts = s1_data["lesson"]["activities"]
    assert len(acts) == 6

    # Resume returns same in-progress session (RF-044)
    s_resume = client.post(
        "/api/v1/lesson-sessions", headers=h_student, json={"lesson_id": lesson["id"]}
    )
    assert s_resume.status_code == 200
    assert s_resume.get_json()["resumed"] is True
    assert s_resume.get_json()["session"]["id"] == session_id

    # Critical Case #2: Client tries to inject fake xp_awarded and is_correct on a WRONG answer!
    first_av_id = acts[0]["activity_version_id"]
    cheat_attempt = client.post(
        "/api/v1/attempts",
        headers=h_student,
        json={
            "activity_version_id": first_av_id,
            "lesson_session_id": session_id,
            "submitted_answer": {"selected_option_ids": ["b"]},  # WRONG!
            "client_event_id": "evt-cheat-1",
            "xp_awarded": 99999,
            "is_correct": True,
        },
    )
    assert cheat_attempt.status_code == 200
    c_data = cheat_attempt.get_json()
    assert c_data["is_correct"] is False
    assert c_data["xp_awarded"] == 0

    # Wrong answer immediately creates a due spaced repetition review item!
    due = client.get("/api/v1/reviews/due", headers=h_student).get_json()
    assert due["count"] == 1
    review_item_id = due["items"][0]["review_item_id"]
    assert "answer_key" not in due["items"][0]["activity"]

    # Now submit correct answers for all 6 activity types
    correct_payloads = [
        {"selected_option_ids": ["a"]},
        {"value": True},
        {"pairs": {"l1": "r1", "l2": "r2"}},
        {"ordered_ids": ["o1", "o2", "o3"]},
        {"rating": "good"},
        {"blanks": {"b1": "  Tângente  ".replace("â", "a")}},  # tests case/whitespace norm
    ]

    first_correct_id = None
    for idx, (act, ans) in enumerate(zip(acts, correct_payloads, strict=True)):
        r = client.post(
            "/api/v1/attempts",
            headers=h_student,
            json={
                "activity_version_id": act["activity_version_id"],
                "lesson_session_id": session_id,
                "submitted_answer": ans,
                "client_event_id": f"evt-ok-{idx}",
            },
        )
        assert r.status_code == 200, r.get_json()
        body = r.get_json()
        assert body["is_correct"] is True
        assert body["xp_awarded"] > 0
        if idx == 0:
            first_correct_id = body["attempt_id"]
            # ADR-005: After 1 correct activity, mastery MUST NOT jump to 1.0/mastered!
            assert body["mastery"]["mastery_score"] < 0.85
            assert body["mastery"]["stage"] != "mastered"

    # Critical Case #3: Replaying exact same client_event_id yields 0 extra XP!
    replay = client.post(
        "/api/v1/attempts",
        headers=h_student,
        json={
            "activity_version_id": acts[0]["activity_version_id"],
            "lesson_session_id": session_id,
            "submitted_answer": {"selected_option_ids": ["a"]},
            "client_event_id": "evt-ok-0",
        },
    )
    assert replay.status_code == 200
    assert replay.get_json()["idempotent_replay"] is True
    assert replay.get_json()["xp_awarded"] == 0

    # Complete lesson session -> awards completion bonus + unlocks achievements
    comp1 = client.post(f"/api/v1/lesson-sessions/{session_id}/complete", headers=h_student)
    assert comp1.status_code == 200
    c1 = comp1.get_json()
    assert c1["already_completed"] is False
    assert c1["completion_bonus_xp"] == 35  # 25 completion + 10 accuracy >= 80%
    xp_after_first = c1["gamification"]["total_xp"]
    assert xp_after_first > 0
    assert c1["gamification"]["streak"]["current"] == 1

    # Critical Case #3: Completing same session a second time MUST NOT duplicate XP!
    comp2 = client.post(f"/api/v1/lesson-sessions/{session_id}/complete", headers=h_student)
    assert comp2.status_code == 200
    assert comp2.get_json()["already_completed"] is True
    assert comp2.get_json()["completion_bonus_xp"] == 0
    assert comp2.get_json()["gamification"]["total_xp"] == xp_after_first

    # Critical Case #8: Republish lesson to v2; prior attempt STILL references v1 activity_version!
    assert (
        client.patch(
            f"/api/v1/builder/lessons/{lesson['id']}",
            headers=h_admin,
            json={"title": "Lição Derivadas v2"},
        ).status_code
        == 200
    )
    pub2 = client.post(f"/api/v1/content/lesson/{lesson['id']}/publish", headers=h_admin)
    assert pub2.status_code == 200
    assert pub2.get_json()["version_number"] == 2

    saved_att = client.get(f"/api/v1/attempts/{first_correct_id}", headers=h_student).get_json()
    assert saved_att["activity_version_id"] == first_av_id

    # Progress & mastery endpoints work cleanly
    prog = client.get("/api/v1/progress/me", headers=h_student).get_json()
    assert prog["total_completed_lessons"] == 1
    mastery = client.get("/api/v1/mastery/me", headers=h_student).get_json()
    assert len(mastery["items"]) == 1
    assert mastery["items"][0]["competency_id"] == comp["id"]

    # Submit due review (may already be scheduled forward since answered correctly above,
    # so verify submitting review endpoint works cleanly)
    rev_res = client.post(
        "/api/v1/reviews/submit",
        headers=h_student,
        json={
            "review_item_id": review_item_id,
            "submitted_answer": {"selected_option_ids": ["a"]},
            "client_event_id": "rev-1",
        },
    )
    assert rev_res.status_code == 200
    assert rev_res.get_json()["is_correct"] is True


def test_streak_respects_user_timezone(app, auth_helpers):
    """Critical Case #9: Streak calculates active local date using user's explicit IANA timezone."""
    from app.extensions import db
    from app.modules.auth.models import User
    from app.modules.gamification.service import update_user_streak

    u_sp = auth_helpers.register("tz.sp@uni.edu.br", timezone="America/Sao_Paulo")
    u_jp = auth_helpers.register("tz.jp@uni.edu.br", timezone="Asia/Tokyo")

    # 2026-11-28 20:00 UTC == 2026-11-28 17:00 in Sao Paulo, but 2026-11-29 05:00 in Tokyo!
    utc_moment = datetime(2026, 11, 28, 20, 0, tzinfo=UTC)
    with app.app_context():
        sp_user = db.session.get(User, u_sp["user"]["id"])
        jp_user = db.session.get(User, u_jp["user"]["id"])
        assert sp_user is not None and jp_user is not None

        s_sp = update_user_streak(sp_user, event_utc=utc_moment)
        s_jp = update_user_streak(jp_user, event_utc=utc_moment)
        db.session.commit()

        assert s_sp.last_active_local_date.isoformat() == "2026-11-28"
        assert s_jp.last_active_local_date.isoformat() == "2026-11-29"
