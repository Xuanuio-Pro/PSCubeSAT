"""Synthetic server-only fixtures; these are not curriculum/approved seed content."""

import json
import unittest
from copy import deepcopy
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from sqlalchemy import func, select

from app.models.learning import ProgressEvent
from app.models.quiz import QuestionBank, QuestionVersion, QuizAttempt, QuizAttemptItem
from app.schemas.quiz import QuestionInput
from app.services.question_banks import validate_distinct
from app.services.quizzes import now
from app.tests import test_learning as learning


def question(index=0):
    # UUID prompts deliberately test mechanics without inventing subject-matter answers.
    return {
        "prompt": f"Fixture {uuid4()} {index}",
        "choices": [{"id": key, "text": "Lựa chọn " + key} for key in "abcd"],
        "correct_choice_id": "a",
        "explanation": "Giải thích chỉ dùng trong kiểm thử.",
        "objective": "Fixture test",
        "difficulty": "medium",
        "source_reference": "document: fixture",
    }


class QuizAPITests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.learning = learning.LearningAPITests()
        await self.learning.asyncSetUp()
        self.fixture = self.learning.fixture
        self.sessions, self.base = self.learning.sessions, self.learning.base
        self.class_a = self.learning.class_a
        self.bank_url = self.base + "/labs/0/question-bank"
        self.attempt_url = self.base + "/labs/0/attempts"

    async def asyncTearDown(self):
        await self.learning.asyncTearDown()

    async def call(self, user, method, url, body=None):
        return await self.fixture.call(user, method, url, body)

    async def bank(self):
        response = await self.call(2, "GET", self.bank_url)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    async def set_reveal(self, reveal, *, max_attempts=3, cooldown_minutes=0):
        bank = await self.bank()
        policy = {k: v for k, v in bank["policy"].items() if k != "revision"}
        policy.update(
            expected_revision=bank["policy"]["revision"],
            reveal_policy=reveal,
            max_attempts=max_attempts,
            cooldown_minutes=cooldown_minutes,
        )
        response = await self.call(2, "PUT", self.base + "/labs/0/quiz-policy", policy)
        self.assertEqual(response.status_code, 200, response.text)

    async def prepare(self, count=5, reveal="after_attempts"):
        from sqlalchemy import delete

        bank = await self.bank()
        async with self.sessions() as db:
            await db.execute(delete(QuestionVersion).where(QuestionVersion.bank_id == bank["id"]))
            for index in range(count):
                db.add(
                    QuestionVersion(
                        id=str(uuid4()),
                        question_id=str(uuid4()),
                        bank_id=bank["id"],
                        content=question(index),
                        status="approved",
                        reviewer=2,
                        reviewed_at=now(),
                    )
                )
            await db.commit()
        response = await self.call(
            2, "POST", self.bank_url + "/publish", {"expected_revision": bank["revision"]}
        )
        if response.status_code != 200:
            return response
        # These legacy-limit tests exercise hard-cap (3 attempts, no cooldown) behavior.
        await self.set_reveal(reveal, max_attempts=3, cooldown_minutes=0)
        self.assertEqual(response.status_code, 200, response.text)
        body = deepcopy(self.learning.body)
        for item in body["lessons"]:
            if item["lesson_id"] == "labtest-0":
                item.update(enabled=True, required=True)
        await self.learning.apply(body)
        return response

    async def start(self, key=None):
        return await self.call(
            4, "POST", self.attempt_url, {"idempotency_key": key or str(uuid4())}
        )

    async def correct(self, attempt):
        async with self.sessions() as db:
            selected = {
                q.id: q.snapshot["correct_choice_id"]
                for q in (
                    await db.execute(
                        select(QuizAttemptItem).where(QuizAttemptItem.attempt_id == attempt["id"])
                    )
                ).scalars()
            }
        result = await self.call(
            4,
            "PUT",
            f"/api/attempts/{attempt['id']}/answers",
            {
                "idempotency_key": str(uuid4()),
                "expected_revision": attempt["answer_revision"],
                "answers": selected,
            },
        )
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    async def test_seed_empty_and_publish_requires_an_approved_question(self):
        async with self.sessions() as db:
            self.assertEqual(
                (await db.execute(select(func.count()).select_from(QuestionBank))).scalar_one(),
                69,  # 9 Lab Test banks + 60 quiz lessons across Lab 0-8
            )
            self.assertEqual(
                (await db.execute(select(func.count()).select_from(QuestionVersion))).scalar_one(),
                4013,  # All 60 lesson quiz CSVs + 9 combined Lab Test CSVs across Lab 0-8
            )
        for count in (0,):
            async with self.sessions() as db:
                from sqlalchemy import delete

                await db.execute(delete(QuestionVersion))
                await db.commit()
            result = await self.prepare(count)
            self.assertEqual(result.status_code, 409)
            self.assertEqual(result.json()["code"], "BANK_NOT_READY")

    async def test_end_to_end_refresh_double_submit_and_private_answers(self):
        await self.prepare()
        self.assertEqual((await self.start()).json()["code"], "PREREQUISITE_NOT_MET")
        await self.learning.complete(0)
        key = str(uuid4())
        attempt = (await self.start(key)).json()
        self.assertEqual(len(attempt["items"]), 5)
        self.assertEqual(len({q["id"] for q in attempt["items"]}), 5)
        self.assertNotIn("correct_choice_id", json.dumps(attempt))
        self.assertNotIn("explanation", json.dumps(attempt))
        repeated = (await self.start()).json()
        self.assertEqual(repeated["id"], attempt["id"])
        self.assertEqual(repeated["items"], attempt["items"])
        refreshed = await self.call(4, "GET", f"/api/attempts/{attempt['id']}/result")
        self.assertEqual(refreshed.json()["items"], attempt["items"])
        await self.correct(attempt)
        for _ in range(2):
            result = await self.call(4, "POST", f"/api/attempts/{attempt['id']}/submit")
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()["score"], 5)
            self.assertFalse(result.json()["revealed"])
        self.assertEqual((await self.start(key)).json()["id"], attempt["id"])
        path = await self.learning.path()
        self.assertEqual(path["labs"][1]["access"], "available")
        stats = await self.call(2, "GET", self.base + "/labs/0/quiz-statistics")
        self.assertEqual(stats.status_code, 200, stats.text)
        self.assertEqual(len(stats.json()), 5)
        self.assertEqual({row["correct_ratio"] for row in stats.json()}, {1})
        async with self.sessions() as db:
            self.assertEqual(
                (
                    await db.execute(
                        select(func.count())
                        .select_from(ProgressEvent)
                        .where(ProgressEvent.kind == "labtest_graded")
                    )
                ).scalar_one(),
                1,
            )

    async def test_expiry_late_answers_limit_and_reveal(self):
        await self.prepare()
        await self.learning.complete(0)
        for _ in range(3):
            attempt = (await self.start()).json()
            await self.correct(attempt)
            future = now() + timedelta(minutes=21)
            with patch("app.services.quizzes.now", return_value=future):
                late = await self.call(
                    4,
                    "PUT",
                    f"/api/attempts/{attempt['id']}/answers",
                    {
                        "idempotency_key": str(uuid4()),
                        "expected_revision": 1,
                        "answers": {attempt["items"][0]["id"]: "b"},
                    },
                )
                self.assertEqual(late.json()["code"], "ATTEMPT_EXPIRED")
            result = await self.call(4, "GET", f"/api/attempts/{attempt['id']}/result")
            self.assertEqual(result.json()["status"], "expired")
            self.assertEqual(result.json()["score"], 5)
        self.assertTrue(result.json()["revealed"])
        self.assertIn("correct_choice_id", result.text)
        self.assertEqual((await self.start()).json()["code"], "ATTEMPT_LIMIT_REACHED")

    async def test_authorization_versioning_and_revision_conflicts(self):
        await self.prepare()
        await self.learning.complete(0)
        attempt = (await self.start()).json()
        for user in (3, 4):
            self.assertEqual((await self.call(user, "GET", self.bank_url)).status_code, 403)
        self.assertEqual(
            (await self.call(3, "GET", f"/api/attempts/{attempt['id']}/result")).status_code, 403
        )
        bank = await self.bank()
        rejected = await self.call(
            2,
            "POST",
            self.bank_url + "/questions",
            {"expected_revision": bank["revision"], "question": question()},
        )
        self.assertEqual(rejected.status_code, 422)
        fork = await self.call(
            2,
            "POST",
            self.bank_url + "/fork",
            {
                "expected_revision": bank["revision"],
                "reason": "Sửa câu bị sai trong phiên bản mới",
                "retire_question_id": bank["questions"][0]["question_id"],
            },
        )
        self.assertEqual(fork.status_code, 200, fork.text)
        self.assertEqual(fork.json()["version"], 2)
        refresh = await self.call(4, "GET", f"/api/attempts/{attempt['id']}/result")
        self.assertEqual(refresh.json()["items"], attempt["items"])
        await self.correct(attempt)
        conflict = await self.call(
            4,
            "PUT",
            f"/api/attempts/{attempt['id']}/answers",
            {"idempotency_key": str(uuid4()), "expected_revision": 0, "answers": {}},
        )
        self.assertEqual(conflict.json()["code"], "VERSION_CONFLICT")
        await self.call(2, "DELETE", self.base + "/members", {"user_id": 4})
        self.assertEqual(
            (await self.call(4, "GET", f"/api/attempts/{attempt['id']}/result")).status_code, 403
        )

    async def test_crud_import_review_and_ai_hidden(self):
        from sqlalchemy import delete

        bank = await self.bank()
        async with self.sessions() as db:
            await db.execute(delete(QuestionVersion).where(QuestionVersion.bank_id == bank["id"]))
            await db.commit()
        bank = await self.bank()
        self.assertFalse(bank["ai_available"])
        content = question()
        response = await self.call(
            2,
            "POST",
            self.bank_url + "/import",
            {
                "expected_revision": bank["revision"],
                "format": "json",
                "content": json.dumps({"questions": [content]}),
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        bank = response.json()
        row = bank["questions"][0]
        self.assertEqual(row["status"], "draft")
        response = await self.call(
            2,
            "POST",
            self.bank_url + f"/questions/{row['id']}/review",
            {"expected_revision": bank["revision"], "status": "approved"},
        )
        self.assertEqual(response.json()["questions"][0]["reviewer"], 2)
        response = await self.call(
            2,
            "PUT",
            self.bank_url + f"/questions/{row['id']}",
            {"expected_revision": response.json()["revision"], "question": content},
        )
        self.assertEqual(response.json()["questions"][0]["status"], "draft")
        duplicate = await self.call(
            2,
            "POST",
            self.bank_url + "/questions",
            {"expected_revision": response.json()["revision"], "question": content},
        )
        self.assertEqual(duplicate.status_code, 422)

    async def test_extra_attempts_reveal_close_and_highest_score(self):
        await self.prepare()
        await self.learning.complete(0)
        first = (await self.start()).json()
        await self.correct(first)
        await self.call(4, "POST", f"/api/attempts/{first['id']}/submit")
        async with self.sessions() as db:
            member_id = (await db.get(QuizAttempt, first["id"])).membership_id
        payload = {
            "membership_id": member_id,
            "extra_attempts": 1,
            "reason": "Mất mạng trong giờ kiểm thử",
            "idempotency_key": str(uuid4()),
        }
        for _ in range(2):
            response = await self.call(2, "POST", self.base + "/labs/0/attempt-grants", payload)
            self.assertEqual(response.status_code, 200, response.text)
        bank = await self.bank()
        close = now() + timedelta(minutes=20)
        policy = {k: v for k, v in bank["policy"].items() if k != "revision"}
        policy.update(
            expected_revision=bank["policy"]["revision"],
            reveal_policy="after_close",
            closes_at=close.isoformat(),
        )
        updated = await self.call(2, "PUT", self.base + "/labs/0/quiz-policy", policy)
        self.assertEqual(updated.status_code, 200, updated.text)
        second = (await self.start()).json()
        self.assertEqual(second["remaining_attempts"], 2)  # 3 default + 1 grant - 2 attempts
        result = await self.call(4, "POST", f"/api/attempts/{second['id']}/submit")
        self.assertEqual(result.json()["score"], 0)
        self.assertEqual(result.json()["highest_score"], 5)
        self.assertFalse(result.json()["revealed"])
        self.assertTrue((await self.learning.path())["labs"][0]["completed"])
        with patch("app.services.quizzes.now", return_value=close + timedelta(seconds=1)):
            result = await self.call(4, "GET", f"/api/attempts/{second['id']}/result")
            self.assertTrue(result.json()["revealed"])
        denied = await self.call(
            2,
            "POST",
            self.base + "/labs/0/attempt-grants",
            {**payload, "idempotency_key": str(uuid4())},
        )
        self.assertEqual(denied.status_code, 422)

    async def test_background_expiry_without_student_request(self):
        from app.services.question_generation import expire_attempts

        await self.prepare()
        await self.learning.complete(0)
        attempt = (await self.start()).json()
        await self.correct(attempt)
        future = now() + timedelta(minutes=21)
        with (
            patch("app.services.quizzes.now", return_value=future),
            patch("app.services.question_generation.now", return_value=future),
        ):
            await expire_attempts(self.sessions)
            await expire_attempts(self.sessions)
        async with self.sessions() as db:
            row = await db.get(QuizAttempt, attempt["id"])
            self.assertEqual((row.status, row.score), ("expired", 5))
            self.assertEqual(
                (
                    await db.execute(
                        select(func.count())
                        .select_from(ProgressEvent)
                        .where(ProgressEvent.kind == "labtest_graded")
                    )
                ).scalar_one(),
                1,
            )

    async def test_csv_atomic_validation_and_choice_ids(self):
        import csv
        import io
        from pathlib import Path

        headers = (
            (Path(__file__).resolve().parents[3] / "public/templates/question-bank.csv")
            .read_text(encoding="utf-8-sig")
            .splitlines()[0]
            .split(",")
        )
        q = question()
        row = {k: v for k, v in q.items() if k != "choices"}
        for index, choice in enumerate(q["choices"], 1):
            row[f"choice_{index}_id"], row[f"choice_{index}_text"] = choice["id"], choice["text"]
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=headers)
        writer.writeheader()
        writer.writerow(row)
        bank = await self.bank()
        from sqlalchemy import delete

        async with self.sessions() as db:
            await db.execute(delete(QuestionVersion).where(QuestionVersion.bank_id == bank["id"]))
            await db.commit()
        bank = await self.bank()
        response = await self.call(
            2,
            "POST",
            self.bank_url + "/import",
            {"expected_revision": bank["revision"], "format": "csv", "content": output.getvalue()},
        )
        self.assertEqual(response.status_code, 200, response.text)
        bank = response.json()
        bad = await self.call(
            2,
            "POST",
            self.bank_url + "/import",
            {
                "expected_revision": bank["revision"],
                "format": "json",
                "content": json.dumps([question(), {**question(), "correct_choice_id": "unknown"}]),
            },
        )
        self.assertEqual(bad.status_code, 422)
        self.assertEqual(len((await self.bank())["questions"]), 1)
        q["choices"][0]["id"] = "changed"
        q["correct_choice_id"] = "changed"
        changed = await self.call(
            2,
            "PUT",
            self.bank_url + "/questions/" + bank["questions"][0]["id"],
            {"expected_revision": bank["revision"], "question": q},
        )
        self.assertEqual(changed.status_code, 422)

    async def test_four_question_types_import_and_student_attempt_grading(self):
        from sqlalchemy import delete

        from app.services.exam_import import SAMPLE_EXAM_TEXT

        bank = await self.bank()
        async with self.sessions() as db:
            await db.execute(delete(QuestionVersion).where(QuestionVersion.bank_id == bank["id"]))
            await db.commit()
        bank = await self.bank()
        imported = await self.call(
            2,
            "POST",
            self.bank_url + "/import",
            {
                "expected_revision": bank["revision"],
                "format": "text",
                "content": SAMPLE_EXAM_TEXT,
            },
        )
        self.assertEqual(imported.status_code, 200, imported.text)
        bank = imported.json()
        self.assertEqual(len(bank["questions"]), 8)

        # Fill remaining 12 questions across all 4 types to reach 20 approved questions
        extra = [
            {
                **question(i),
                "question_type": "multiple_choice",
                "correct_choice_id": "a|c",
            }
            if i % 3 == 0
            else (
                {
                    **question(i),
                    "question_type": "true_false",
                    "choices": [
                        {"id": "a", "text": f"[1, NB] Ý a {i}"},
                        {"id": "b", "text": f"[1, NB] Ý b {i}"},
                        {"id": "c", "text": f"[0, TH] Ý c {i}"},
                        {"id": "d", "text": f"[2, VD] Ý d {i}"},
                    ],
                    "correct_choice_id": "ĐSSĐ",
                }
                if i % 3 == 1
                else {
                    **question(i),
                    "question_type": "short_answer",
                    "choices": [],
                    "correct_choice_id": str(10 + i),
                }
            )
            for i in range(12)
        ]
        imported2 = await self.call(
            2,
            "POST",
            self.bank_url + "/import",
            {
                "expected_revision": bank["revision"],
                "format": "json",
                "content": json.dumps({"questions": extra}),
            },
        )
        self.assertEqual(imported2.status_code, 200, imported2.text)
        bank = imported2.json()
        for q in bank["questions"]:
            reviewed = await self.call(
                2,
                "POST",
                self.bank_url + f"/questions/{q['id']}/review",
                {"expected_revision": bank["revision"], "status": "approved"},
            )
            self.assertEqual(reviewed.status_code, 200, reviewed.text)
            bank = reviewed.json()
        published = await self.call(
            2, "POST", self.bank_url + "/publish", {"expected_revision": bank["revision"]}
        )
        self.assertEqual(published.status_code, 200, published.text)
        body = deepcopy(self.learning.body)
        for item in body["lessons"]:
            if item["lesson_id"] == "labtest-0":
                item.update(enabled=True, required=True)
        await self.learning.apply(body)
        await self.learning.complete(0)
        attempt = (await self.start()).json()
        for item in attempt["items"]:
            for choice in item["choices"]:
                self.assertFalse(choice["text"].startswith("["))
        await self.correct(attempt)
        submitted = await self.call(4, "POST", f"/api/attempts/{attempt['id']}/submit")
        self.assertEqual(submitted.status_code, 200, submitted.text)
        # 20 were approved; the default Lab Test policy draws 10 of them, all answered correctly.
        self.assertEqual(len(attempt["items"]), 10)
        self.assertEqual(submitted.json()["score"], 10)

    async def submit_attempt(self, *, correct):
        attempt = (await self.start()).json()
        self.assertEqual(attempt["policy"]["reveal_policy"], "after_pass")
        if correct:
            await self.correct(attempt)
        result = await self.call(4, "POST", f"/api/attempts/{attempt['id']}/submit")
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    async def test_after_pass_reveals_explanations_as_soon_as_the_attempt_passes(self):
        await self.prepare(reveal="after_pass")
        await self.learning.complete(0)
        result = await self.submit_attempt(correct=True)
        self.assertTrue(result["passed"])
        self.assertTrue(result["revealed"])
        self.assertIn("correct_choice_id", result["items"][0])
        self.assertIn("explanation", result["items"][0])
        # Once the answers were shown the Lab Test locks, so nothing can be retaken.
        self.assertEqual((await self.start()).json()["code"], "ATTEMPT_LIMIT_REACHED")

    async def test_after_pass_keeps_failed_attempts_hidden_until_the_tries_run_out(self):
        await self.prepare(reveal="after_pass")
        await self.learning.complete(0)
        for number in (1, 2):
            result = await self.submit_attempt(correct=False)
            self.assertFalse(result["passed"], number)
            self.assertFalse(result["revealed"], number)
            self.assertNotIn("correct_choice_id", result["items"][0])
        last = await self.submit_attempt(correct=False)
        self.assertEqual(last["remaining_attempts"], 0)
        self.assertTrue(last["revealed"])


class QuizValidationTests(unittest.TestCase):
    def test_bad_choices_answers_and_near_duplicates(self):
        value = question()
        for mutation in ({"correct_choice_id": "missing"}, {"choices": [value["choices"][0]] * 4}):
            with self.assertRaises(ValueError):
                QuestionInput.model_validate({**value, **mutation})
        # Math operators (+ vs -, - vs *) stay distinct even if NFKC/whitespace-normalized.
        formula_q = QuestionInput.model_validate(
            {
                **value,
                "choices": [
                    {"id": "a", "text": "+50°C"},
                    {"id": "b", "text": "-50°C"},
                    {"id": "c", "text": "NDVI = (NIR - Red) / (NIR + Red)"},
                    {"id": "d", "text": "NDVI = (NIR * Red) / (NIR + Red)"},
                ],
            }
        )
        self.assertEqual(len(formula_q.choices), 4)
        with self.assertRaises(ValueError):
            QuestionInput.model_validate(
                {
                    **value,
                    "choices": [
                        {"id": "a", "text": " +50 °C "},
                        {"id": "b", "text": "+50 °C"},
                        {"id": "c", "text": "-50 °C"},
                        {"id": "d", "text": "0 °C"},
                    ],
                }
            )
        with self.assertRaises(Exception):
            validate_distinct([value], [{**value, "prompt": value["prompt"] + "!"}])

    def test_four_question_types_exam_parser_and_tf_prefix_shuffle(self):
        import base64
        import random

        from app.services.exam_import import (
            SAMPLE_EXAM_TEXT,
            merge_questions_and_answers,
            parse_docx_questions,
            parse_exam_text,
            parse_xlsx_questions,
            sample_answer_xlsx,
            sample_question_bank_xlsx,
            sample_question_docx,
            shuffle_true_false_choices,
        )

        # 1. Parse sample 4-part exam text
        parsed_text = [
            QuestionInput.model_validate(q).model_dump() for q in parse_exam_text(SAMPLE_EXAM_TEXT)
        ]
        self.assertEqual(len(parsed_text), 8)
        self.assertEqual(parsed_text[0]["question_type"], "single_choice")
        self.assertEqual(parsed_text[0]["correct_choice_id"], "d")
        self.assertEqual(parsed_text[1]["question_type"], "multiple_choice")
        self.assertEqual(parsed_text[1]["correct_choice_id"], "a|b|d")
        self.assertEqual(parsed_text[4]["question_type"], "true_false")
        self.assertEqual(parsed_text[4]["correct_choice_id"], "a:Đ|b:S|c:S|d:Đ")
        self.assertEqual(parsed_text[6]["question_type"], "short_answer")
        self.assertEqual(parsed_text[6]["correct_choice_id"], "10")

        # 1b. Parse separate Question File (.docx without answers) + Answer File (.xlsx)
        q_docx_b64 = base64.b64encode(sample_question_docx()).decode()
        a_xlsx_b64 = base64.b64encode(sample_answer_xlsx()).decode()
        questions_only = parse_docx_questions(q_docx_b64)
        self.assertTrue(all(not q["correct_choice_id"] for q in questions_only))
        merged = merge_questions_and_answers(questions_only, "xlsx", a_xlsx_b64)
        validated_merged = [QuestionInput.model_validate(q).model_dump() for q in merged]
        self.assertEqual(len(validated_merged), 8)
        self.assertEqual(validated_merged[0]["correct_choice_id"], "d")
        self.assertEqual(validated_merged[1]["correct_choice_id"], "a|b|d")
        self.assertEqual(validated_merged[4]["correct_choice_id"], "a:Đ|b:S|c:S|d:Đ")
        self.assertEqual(validated_merged[6]["correct_choice_id"], "10")

        # 2. Parse sample Excel (.xlsx) with all 4 question types
        xlsx_b64 = base64.b64encode(sample_question_bank_xlsx()).decode()
        parsed_xlsx = [
            QuestionInput.model_validate(q).model_dump() for q in parse_xlsx_questions(xlsx_b64)
        ]
        self.assertEqual(len(parsed_xlsx), 4)
        self.assertEqual(
            [q["question_type"] for q in parsed_xlsx],
            ["single_choice", "multiple_choice", "true_false", "short_answer"],
        )

        # 3. Verify True/False prefix shuffling rules [0, 1, 2, ...]
        tf_choices = [
            {"id": "a", "text": "[1, NB] Ý 1a"},
            {"id": "b", "text": "[1, NB] Ý 1b"},
            {"id": "c", "text": "[0, TH] Ý 0 tự do"},
            {"id": "d", "text": "[2, VD] Ý 2"},
        ]
        rng = random.Random(42)
        for _ in range(30):
            shuffled = shuffle_true_false_choices(rng, tf_choices)
            ids = [c["id"] for c in shuffled]
            # Order 1 items ('a' and 'b') must stay adjacent when 'c' (order 0) is removed,
            # and in the actual list 'a' and 'b' are in the same contiguous block and before 'd' (order 2).
            pos_a, pos_b, pos_d = ids.index("a"), ids.index("b"), ids.index("d")
            self.assertEqual(abs(pos_a - pos_b), 1)
            self.assertLess(max(pos_a, pos_b), pos_d)
