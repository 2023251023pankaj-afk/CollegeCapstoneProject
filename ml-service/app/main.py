"""
HTTP layer for the FindYourCollege recommendation engine (Flask).

All of the interesting work lives in `recommender.py` and `features.py`; this
module only parses requests, validates them with the Pydantic schemas and
serialises the response. Keeping the engine framework-free is what lets the
unit tests exercise the maths directly without spinning up a server.

Endpoints
    GET  /health                  service + dataset status
    GET  /meta                    filter vocabulary for the mobile app
    POST /recommend               weighted-KNN recommendations
    GET  /similar/<program_id>    nearest neighbours of a programme
    GET  /programs/<program_id>   full programme record
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

from flask import Flask, jsonify, request
from pydantic import ValidationError

from . import config
from .data_loader import Dataset, load_dataset
from .recommender import Recommender
from .schemas import RecommendRequest

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("findyourcollege.ml")

SERVICE_VERSION = "1.0.0"


def create_app(dataset_path: Optional[str] = None) -> Flask:
    app = Flask(__name__)
    app.config["JSON_SORT_KEYS"] = False

    path = dataset_path or config.COLLEGES_DATA_PATH
    dataset: Dataset = load_dataset(path)
    recommender = Recommender(dataset)
    logger.info(
        "loaded %s colleges / %s programmes from %s",
        dataset.college_count, dataset.program_count, path,
    )

    app.extensions["dataset"] = dataset
    app.extensions["recommender"] = recommender

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        return response

    # ------------------------------------------------------------------
    # System
    # ------------------------------------------------------------------

    @app.get("/health")
    def health():
        return jsonify({
            "status": "ok",
            "service": "findyourcollege-ml",
            "version": SERVICE_VERSION,
            "colleges": dataset.college_count,
            "programs": dataset.program_count,
            # The file name only: a full path shows the server's folder layout.
            "dataset": Path(path).name,
            "default_k": config.DEFAULT_K,
        })

    @app.get("/meta")
    def meta():
        """Vocabulary the mobile app needs to build its preference/filter UI."""
        return jsonify({
            "branches": dataset.branches(),
            "states": dataset.states(),
            "college_types": dataset.college_types(),
            "exams": dataset.exams(),
            "streams": dataset.streams(),
            "degrees": dataset.degrees(),
            "categories": ["GENERAL", "EWS", "OBC", "SC", "ST", "PWD"],
            "fee_range": dataset.fee_range(),
            "factors": [
                {"key": "cutoff_safety", "label": "Admission safety"},
                {"key": "distance", "label": "Distance from home"},
                {"key": "fees", "label": "Fees and value"},
                {"key": "placement", "label": "Placements"},
                {"key": "environment", "label": "Campus environment"},
                {"key": "reputation", "label": "Ranking and accreditation"},
            ],
            "dataset": dataset.meta,
        })

    # ------------------------------------------------------------------
    # Recommendation
    # ------------------------------------------------------------------

    @app.post("/recommend")
    def recommend():
        payload = request.get_json(silent=True)
        if payload is None:
            return jsonify({"error": "A JSON body is required"}), 400
        try:
            parsed = RecommendRequest.model_validate(payload)
        except ValidationError as exc:
            return jsonify({"error": "Invalid request", "details": exc.errors(include_context=False, include_url=False)}), 422

        if parsed.k > config.MAX_K:
            return jsonify({"error": f"k must not exceed {config.MAX_K}"}), 400

        response = recommender.recommend(parsed)
        return jsonify(response.model_dump())

    @app.get("/similar/<path:program_id>")
    def similar(program_id: str):
        if program_id not in dataset.by_program_id:
            return jsonify({"error": f"Unknown program_id {program_id}"}), 404
        try:
            k = max(1, min(25, int(request.args.get("k", 6))))
        except ValueError:
            return jsonify({"error": "k must be an integer"}), 400
        return jsonify({"program_id": program_id, "neighbours": recommender.similar(program_id, k)})

    # ------------------------------------------------------------------
    # Catalogue
    # ------------------------------------------------------------------

    @app.get("/programs/<path:program_id>")
    def program_detail(program_id: str):
        program = dataset.by_program_id.get(program_id)
        if not program:
            return jsonify({"error": f"Unknown program_id {program_id}"}), 404
        return jsonify(program)

    @app.errorhandler(500)
    def internal_error(exc):  # pragma: no cover - defensive
        logger.exception("unhandled error: %s", exc)
        return jsonify({"error": "Internal server error"}), 500

    return app


app = create_app()


def run() -> None:  # pragma: no cover - convenience entry point
    app.run(host=config.HOST, port=config.PORT, debug=False)


if __name__ == "__main__":  # pragma: no cover
    run()
