"""HTTP-layer tests, run against Flask's test client (no server needed)."""

import unittest

from app.main import create_app


class ApiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = create_app()
        cls.app.config["TESTING"] = True
        cls.client = cls.app.test_client()

    def valid_body(self, **overrides):
        body = {
            "profile": {
                "marks_10": 88, "marks_12": 91,
                "exams": {"JEE_MAIN": {"rank": 12000}},
                "category": "OBC", "gender": "F",
                "domicile_state": "Uttar Pradesh",
                "home_lat": 28.4744, "home_lon": 77.4820,
            },
            "preferences": {"branches": ["CSE", "IT"], "streams": ["Engineering"],
                            "max_annual_fee_inr": 250000},
            "weights": {"placement": 5, "fees": 4, "distance": 3,
                        "environment": 3, "reputation": 3, "cutoff_safety": 4},
            "k": 5,
        }
        body.update(overrides)
        return body


class TestSystemEndpoints(ApiTestCase):
    def test_health(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["status"], "ok")
        self.assertGreater(payload["colleges"], 0)
        self.assertGreater(payload["programs"], 0)

    def test_health_does_not_show_server_paths(self):
        self.assertNotIn("/", str(self.client.get("/health").get_json()["dataset"]))

    def test_meta_exposes_filter_vocabulary(self):
        payload = self.client.get("/meta").get_json()
        for key in ("branches", "states", "college_types", "exams", "categories", "factors"):
            self.assertIn(key, payload)
            self.assertTrue(payload[key])
        self.assertEqual(len(payload["factors"]), 6)

    def test_meta_carries_the_data_disclaimer(self):
        payload = self.client.get("/meta").get_json()
        self.assertIn("data_disclaimer", payload["dataset"])

    def test_cors_header_present(self):
        self.assertEqual(
            self.client.get("/health").headers.get("Access-Control-Allow-Origin"), "*"
        )


class TestRecommendEndpoint(ApiTestCase):
    def test_returns_ranked_results(self):
        response = self.client.post("/recommend", json=self.valid_body())
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertLessEqual(len(payload["results"]), 5)
        self.assertTrue(payload["results"])
        scores = [r["match_score"] for r in payload["results"]]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_result_shape_is_complete(self):
        result = self.client.post("/recommend", json=self.valid_body()).get_json()["results"][0]
        for key in ("program_id", "college_id", "name", "branch", "match_score",
                    "rank_status", "annual_fee_inr", "factors", "why"):
            self.assertIn(key, result)
        self.assertEqual(len(result["factors"]), 6)

    def test_a_budget_that_is_not_a_whole_number_is_accepted(self):
        """The app lets a student type any amount, and one paisa of it used to
        turn every request afterwards into a 422."""
        body = self.valid_body()
        body["preferences"]["max_annual_fee_inr"] = 250000.5
        response = self.client.post("/recommend", json=body)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["results"])

    def test_courses_carry_a_readable_short_name(self):
        """Without it the app can only print codes such as BA_ECO."""
        body = self.valid_body(k=20)
        body["preferences"] = {"streams": ["Arts & Humanities"]}
        results = self.client.post("/recommend", json=body).get_json()["results"]
        self.assertTrue(results)
        self.assertTrue(all(r["branch_short"] for r in results))

    def test_meta_block_is_returned(self):
        meta = self.client.post("/recommend", json=self.valid_body()).get_json()["meta"]
        for key in ("k", "total_programs", "eligible_programs", "returned",
                    "weights_normalised", "filtered_out"):
            self.assertIn(key, meta)

    def test_rejects_non_json(self):
        response = self.client.post("/recommend", data="not json",
                                    content_type="text/plain")
        self.assertEqual(response.status_code, 400)

    def test_rejects_invalid_payload(self):
        response = self.client.post("/recommend", json={"profile": {"marks_12": 500}})
        self.assertEqual(response.status_code, 422)
        self.assertIn("details", response.get_json())

    def test_rejects_oversized_k(self):
        response = self.client.post("/recommend", json=self.valid_body(k=99))
        self.assertEqual(response.status_code, 400)

    def test_rejects_unknown_category(self):
        body = self.valid_body()
        body["profile"]["category"] = "XYZ"
        response = self.client.post("/recommend", json=body)
        self.assertEqual(response.status_code, 422)

    def test_rejects_unknown_exam(self):
        body = self.valid_body()
        body["profile"]["exams"] = {"FOO": {"rank": 5}}
        response = self.client.post("/recommend", json=body)
        self.assertEqual(response.status_code, 422)

    def test_category_and_exam_case_is_normalised(self):
        body = self.valid_body()
        body["profile"]["category"] = "obc"
        body["profile"]["exams"] = {"jee_main": {"rank": 12000}}
        response = self.client.post("/recommend", json=body)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["results"])

    def test_empty_profile_still_answers(self):
        response = self.client.post("/recommend", json={"profile": {}, "k": 3})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["meta"]["notes"])


class TestCatalogueEndpoints(ApiTestCase):
    def test_similar(self):
        payload = self.client.get("/similar/nit-trichy--cse?k=4").get_json()
        self.assertEqual(payload["program_id"], "nit-trichy--cse")
        self.assertEqual(len(payload["neighbours"]), 4)
        self.assertNotIn("nit-trichy--cse", [n["program_id"] for n in payload["neighbours"]])

    def test_similar_unknown_programme(self):
        self.assertEqual(self.client.get("/similar/nope--xyz").status_code, 404)

    def test_program_detail(self):
        payload = self.client.get("/programs/iit-bombay--cse").get_json()
        self.assertEqual(payload["program_id"], "iit-bombay--cse")
        self.assertIn("closing_ranks", payload)
        self.assertIn("college", payload)

    def test_program_detail_unknown(self):
        self.assertEqual(self.client.get("/programs/nope--xyz").status_code, 404)


if __name__ == "__main__":
    unittest.main()
