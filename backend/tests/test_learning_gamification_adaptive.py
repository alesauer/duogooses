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


def test_gamification_full_rules_daily_cap_streak_freeze_bonus_min_xp_and_achievements(
    app, client, auth_helpers
):
    """End-to-end audit of ALL gamification engine rules: daily XP cap, anti-farming,
    min XP for streak, default freezes, streak bonus, broken streak display,
    inactive achievement guard, perfect_lessons threshold > 1 and level validation."""
    from datetime import timedelta

    from sqlalchemy import select

    from app.core.time import utcnow
    from app.extensions import db
    from app.modules.auth.models import User
    from app.modules.gamification.models import StreakRecord, XPTransaction
    from app.modules.gamification.service import update_user_streak

    admin = auth_helpers.register("admin.gam.full@uni.edu.br")
    student = auth_helpers.register("aluno.gam.full@uni.edu.br", timezone="America/Sao_Paulo")
    auth_helpers.set_global_roles(admin["user"]["id"], ["platform_admin"])
    h_admin = auth_helpers.auth_headers(admin["access_token"])
    h_student = auth_helpers.auth_headers(student["access_token"])

    # 1. Configure custom admin gamification rules
    rules_payload = {
        "xp_easy": 20,
        "xp_medium": 30,
        "xp_hard": 40,
        "xp_lesson_complete": 25,
        "xp_accuracy_bonus": 10,
        "xp_streak_bonus": 15,
        "xp_daily_cap": 60,
        "anti_farming_cooldown_hours": 12,
        "default_timezone": "America/Sao_Paulo",
        "streak_min_xp_per_day": 20,
        "streak_default_freezes": 2,
    }
    upd = client.put("/api/v1/admin/gamification/settings", headers=h_admin, json=rules_payload)
    assert upd.status_code == 200

    # Level validation guards: reject duplicate level & non-zero starting min_xp
    assert (
        client.put(
            "/api/v1/admin/gamification/levels",
            headers=h_admin,
            json={
                "levels": [
                    {"level": 1, "name": "Base", "min_xp": 0},
                    {"level": 1, "name": "Dup", "min_xp": 50},
                ]
            },
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/v1/admin/gamification/levels",
            headers=h_admin,
            json={"levels": [{"level": 1, "name": "Base", "min_xp": 10}]},
        ).status_code
        == 422
    )

    # Create 1 inactive achievement (must NEVER unlock) + 1 perfect_lessons threshold=2 achievement
    inact = client.post(
        "/api/v1/admin/gamification/achievements",
        headers=h_admin,
        json={
            "title": "Conquista Desativada",
            "description": "Não deve desbloquear",
            "criteria_type": "lessons_completed",
            "criteria_threshold": 1,
            "xp_reward": 50,
            "is_active": False,
        },
    )
    assert inact.status_code == 201
    perf2 = client.post(
        "/api/v1/admin/gamification/achievements",
        headers=h_admin,
        json={
            "title": "Duas Perfeitas",
            "description": "Concluir 2 lições perfeitas",
            "criteria_type": "perfect_lessons",
            "criteria_threshold": 2,
            "xp_reward": 50,
            "is_active": True,
        },
    )
    assert perf2.status_code == 201

    _subj, _comp, lesson = _create_published_lesson_with_all_types(client, h_admin)
    started = client.post(
        "/api/v1/lesson-sessions", headers=h_student, json={"lesson_id": lesson["id"]}
    ).get_json()
    session_id = started["session"]["id"]
    acts = started["lesson"]["activities"]

    # 2. Wrong answer (0 XP < streak_min_xp_per_day=20) must NOT activate streak!
    wrong = client.post(
        "/api/v1/attempts",
        headers=h_student,
        json={
            "activity_version_id": acts[0]["activity_version_id"],
            "lesson_session_id": session_id,
            "submitted_answer": {"selected_option_ids": ["b"]},
            "client_event_id": "gam-wrong-1",
        },
    )
    assert wrong.status_code == 200
    assert wrong.get_json()["xp_awarded"] == 0

    g0 = client.get("/api/v1/gamification/me", headers=h_student).get_json()
    assert g0["streak"]["current"] == 0
    assert g0["streak"]["active_today"] is False
    assert g0["streak"]["freeze_tokens"] == 2  # respects streak_default_freezes=2!

    # 3. Daily XP cap enforcement (cap=60): easy(20) + easy(20) + medium(30->clamped 20) + medium(0)
    correct_payloads = [
        {"selected_option_ids": ["a"]},
        {"value": True},
        {"pairs": {"l1": "r1", "l2": "r2"}},
        {"ordered_ids": ["o1", "o2", "o3"]},
        {"rating": "good"},
        {"blanks": {"b1": "tangente"}},
    ]
    awarded_list = []
    for idx, (act, ans) in enumerate(zip(acts, correct_payloads, strict=True)):
        r = client.post(
            "/api/v1/attempts",
            headers=h_student,
            json={
                "activity_version_id": act["activity_version_id"],
                "lesson_session_id": session_id,
                "submitted_answer": ans,
                "client_event_id": f"gam-ok-{idx}",
            },
        )
        assert r.status_code == 200
        awarded_list.append(r.get_json()["xp_awarded"])

    assert awarded_list == [20, 20, 20, 0, 0, 0]

    # Streak is now active because earned today (60) >= streak_min_xp_per_day (20)
    g1 = client.get("/api/v1/gamification/me", headers=h_student).get_json()
    assert g1["streak"]["current"] == 1
    assert g1["streak"]["active_today"] is True
    assert g1["streak"]["freeze_tokens"] == 2

    # 4. Anti-farming cooldown: raise cap to 500, retry same activity with new event_id -> 0 XP
    assert (
        client.put(
            "/api/v1/admin/gamification/settings",
            headers=h_admin,
            json={**rules_payload, "xp_daily_cap": 500},
        ).status_code
        == 200
    )
    farm = client.post(
        "/api/v1/attempts",
        headers=h_student,
        json={
            "activity_version_id": acts[0]["activity_version_id"],
            "lesson_session_id": session_id,
            "submitted_answer": {"selected_option_ids": ["a"]},
            "client_event_id": "gam-farm-new-id",
        },
    )
    assert farm.status_code == 200
    assert farm.get_json()["xp_awarded"] == 0

    # 5. Complete 1st perfect lesson -> verify achievements
    comp_res = client.post(
        f"/api/v1/lesson-sessions/{session_id}/complete", headers=h_student
    ).get_json()
    unlocked_slugs = {a["slug"] for a in comp_res["newly_unlocked_achievements"]}
    assert "first_lesson" in unlocked_slugs
    assert "perfect_lesson" in unlocked_slugs
    # Inactive achievement MUST NOT unlock, and perfect_lessons threshold=2 MUST NOT unlock on 1st!
    assert "conquista_desativada" not in unlocked_slugs
    assert "duas_perfeitas" not in unlocked_slugs

    my_ach = client.get("/api/v1/users/me/achievements", headers=h_student).get_json()["items"]
    by_slug = {a["slug"]: a for a in my_ach}
    assert "conquista_desativada" not in by_slug  # hidden while locked & inactive
    assert by_slug["duas_perfeitas"]["unlocked"] is False
    assert by_slug["duas_perfeitas"]["current_progress"] == 1

    # Deactivating an ALREADY-UNLOCKED achievement preserves it for the student
    first_lesson_id = by_slug["first_lesson"]["id"]
    assert (
        client.patch(
            f"/api/v1/admin/gamification/achievements/{first_lesson_id}",
            headers=h_admin,
            json={"is_active": False},
        ).status_code
        == 200
    )
    my_ach_after = client.get("/api/v1/users/me/achievements", headers=h_student).get_json()[
        "items"
    ]
    assert any(a["slug"] == "first_lesson" and a["unlocked"] is True for a in my_ach_after)

    # 6. Multi-day streak bonus (+15 XP), freeze consumption, and stale broken streak live display
    with app.app_context():
        u = db.session.get(User, student["user"]["id"])
        assert u is not None
        base_dt = utcnow()
        # Reset streak record to deterministic Day 1 (base_dt - 5 days)
        sr = db.session.get(StreakRecord, u.id)
        assert sr is not None
        db.session.delete(sr)
        db.session.flush()

        d1 = base_dt - timedelta(days=5)
        d2 = base_dt - timedelta(days=4)
        d4 = base_dt - timedelta(days=2)  # skipped d3 -> should consume 1 of 2 freezes

        s1 = update_user_streak(u, event_utc=d1)
        assert s1 is not None and s1.current_streak == 1 and s1.freeze_tokens == 2

        s2 = update_user_streak(u, event_utc=d2)
        assert s2 is not None and s2.current_streak == 2 and s2.freeze_tokens == 2

        s4 = update_user_streak(u, event_utc=d4)
        assert s4 is not None and s4.current_streak == 3 and s4.freeze_tokens == 1
        assert s4.longest_streak == 3

        # Confirm streak_bonus (+15 XP) was awarded for d2 and d4 (2 times = 30 XP)
        streak_txs = db.session.scalars(
            select(XPTransaction).where(
                XPTransaction.user_id == u.id,
                XPTransaction.source_type == "streak_bonus",
            )
        ).all()
        assert len(streak_txs) == 2
        assert all(tx.amount == 15 for tx in streak_txs)

        # Simulate stale streak broken 10 days ago
        s4.last_active_local_date = (base_dt - timedelta(days=10)).date()
        db.session.commit()

    g_broken = client.get("/api/v1/gamification/me", headers=h_student).get_json()
    assert g_broken["streak"]["current"] == 0
    assert g_broken["streak"]["longest"] == 3
    assert g_broken["streak"]["active_today"] is False
