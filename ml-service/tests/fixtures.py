"""
A tiny hand-built dataset with known values.

Behaviour tests run against the real seed data, but assertions about exact
ordering need a fixture whose numbers are chosen deliberately - otherwise a
change to the random generator would break unrelated tests.

Three colleges, each with two programmes:
  near-cheap    Greater Noida, low fee, weak placements, weak reputation
  far-premium   Chennai, high fee, excellent placements, top reputation
  mid-balanced  Jaipur, mid fee, mid everything
"""

from __future__ import annotations

from app.data_loader import Dataset


def _college(cid, name, state, city, lat, lon, fee, placement_pct, median,
             env_value, nirf, naac, quota_scheme="AI", women_only=False,
             hostel=True, college_type="Private", stream="Engineering"):
    return {
        "college_id": cid,
        "name": name,
        "short_name": name,
        "type": college_type,
        "city": city,
        "state": state,
        "location": {"lat": lat, "lon": lon},
        "exam": "JEE_MAIN",
        "quota_scheme": quota_scheme,
        "established": 1990,
        "stream": stream,
        "accreditation": {"nirf_rank": nirf, "naac_grade": naac, "approvals": ["AICTE"]},
        "placement": {
            "placement_percent": placement_pct,
            "median_package_lpa": median,
            "avg_package_lpa": median + 1,
            "highest_package_lpa": median * 4,
            "top_recruiters": ["Example Corp"],
        },
        "environment": {
            "infrastructure": env_value,
            "hostel_mess": env_value,
            "faculty_student_ratio": env_value,
            "safety": env_value,
            "extracurricular": env_value,
            "student_rating": env_value,
        },
        "hostel_available": hostel,
        "women_only": women_only,
        "female_supernumerary_seats": False,
        "min_12_percent": {"general": 75, "reserved": 65},
        "programs": [
            {
                "program_id": f"{cid}--cse",
                "branch": "Computer Science and Engineering",
                "branch_code": "CSE",
                "degree": "B.Tech",
                "duration_years": 4,
                "seats": 60,
                "annual_fee_inr": fee,
                "hostel_fee_inr": 50000,
                "closing_ranks": {"2025": {"AI": {"GENERAL": 20000, "OBC": 42000,
                                                  "SC": 100000, "PWD": 250000}}},
            },
            {
                "program_id": f"{cid}--me",
                "branch": "Mechanical Engineering",
                "branch_code": "ME",
                "degree": "B.Tech",
                "duration_years": 4,
                "seats": 60,
                "annual_fee_inr": int(fee * 0.9),
                "hostel_fee_inr": 50000,
                "closing_ranks": {"2025": {"AI": {"GENERAL": 60000, "OBC": 126000,
                                                  "SC": 300000, "PWD": 600000}}},
            },
        ],
    }


def mini_dataset() -> Dataset:
    payload = {
        "_meta": {"dataset": "test fixture"},
        "colleges": [
            _college("near-cheap", "Near Cheap Institute", "Uttar Pradesh", "Greater Noida",
                     28.4744, 77.4820, fee=90000, placement_pct=60, median=4.0,
                     env_value=3.0, nirf=180, naac="B+"),
            _college("far-premium", "Far Premium Institute", "Tamil Nadu", "Chennai",
                     13.0827, 80.2707, fee=400000, placement_pct=97, median=20.0,
                     env_value=4.8, nirf=5, naac="A++"),
            _college("mid-balanced", "Mid Balanced Institute", "Rajasthan", "Jaipur",
                     26.9124, 75.7873, fee=200000, placement_pct=82, median=10.0,
                     env_value=4.0, nirf=70, naac="A"),
        ],
    }
    return Dataset(payload)


def women_only_dataset() -> Dataset:
    payload = {
        "_meta": {"dataset": "test fixture"},
        "colleges": [
            _college("women-college", "Women Only Institute", "Delhi", "New Delhi",
                     28.6139, 77.2090, fee=100000, placement_pct=85, median=9.0,
                     env_value=4.2, nirf=40, naac="A", women_only=True),
            _college("open-college", "Open Institute", "Delhi", "New Delhi",
                     28.6139, 77.2090, fee=100000, placement_pct=85, median=9.0,
                     env_value=4.2, nirf=40, naac="A"),
        ],
    }
    return Dataset(payload)


def _merit_college(cid, name, city, state, lat, lon, *, channel, stream,
                   cutoff=None, min_12=45, fee=30000, nirf=None, naac="A",
                   placement_pct=60, median=5.0, env_value=4.0,
                   college_type="Government"):
    """
    A college that admits on class-12 marks rather than an entrance-exam rank.

    `cutoff` is the GENERAL class-12 percentage cutoff; the reserved categories
    sit below it in points, the way a published merit list actually moves.
    """
    admission = {
        "channel": channel,
        "exam": None,
        "quota_scheme": "STATE",
        "min_12_percent": {"general": min_12, "reserved": max(35, min_12 - 5)},
    }
    if cutoff is not None:
        admission["cutoff_percent_12"] = {
            "2025": {
                "GENERAL": cutoff,
                "EWS": cutoff - 1.5,
                "OBC": cutoff - 3.5,
                "SC": cutoff - 8.0,
                "ST": cutoff - 10.5,
                "PWD": cutoff - 13.0,
            }
        }
    return {
        "college_id": cid,
        "name": name,
        "short_name": name,
        "type": college_type,
        "city": city,
        "state": state,
        "location": {"lat": lat, "lon": lon},
        "exam": None,
        "quota_scheme": "STATE",
        "established": 1960,
        "stream": stream,
        "accreditation": {"nirf_rank": nirf, "naac_grade": naac, "approvals": ["UGC"]},
        "placement": {
            "placement_percent": placement_pct,
            "median_package_lpa": median,
            "avg_package_lpa": median + 0.5,
            "highest_package_lpa": median * 3,
            "top_recruiters": ["Example Corp"],
        },
        "environment": {k: env_value for k in
                        ("infrastructure", "hostel_mess", "faculty_student_ratio",
                         "safety", "extracurricular", "student_rating")},
        "hostel_available": True,
        "women_only": False,
        "female_supernumerary_seats": False,
        "min_12_percent": {"general": min_12, "reserved": max(35, min_12 - 5)},
        "programs": [{
            "program_id": f"{cid}--bcom",
            "branch": "B.Com (Honours)",
            "branch_code": "BCOM_H",
            "degree": "B.Com (Hons)",
            "duration_years": 3,
            "seats": 100,
            "annual_fee_inr": fee,
            "hostel_fee_inr": 40000,
            "closing_ranks": {},
            "admission": admission,
        }],
    }


def merit_dataset() -> Dataset:
    """
    One rank-based college and three that admit on class-12 marks: a selective
    merit list, a modest merit list, and an open-admission private university.
    """
    payload = {
        "_meta": {"dataset": "test fixture"},
        "colleges": [
            _college("rank-only", "Rank Only Institute", "Delhi", "New Delhi",
                     28.6139, 77.2090, fee=150000, placement_pct=85, median=9.0,
                     env_value=4.0, nirf=40, naac="A"),
            _merit_college("selective-merit", "Selective Merit College", "New Delhi", "Delhi",
                           28.6139, 77.2090, channel="MERIT_12", stream="Commerce",
                           cutoff=95.0, min_12=60, nirf=12, naac="A++"),
            _merit_college("modest-merit", "Modest Merit College", "Varanasi", "Uttar Pradesh",
                           25.3020, 82.9950, channel="MERIT_12", stream="Commerce",
                           cutoff=68.0, min_12=40, naac="B++"),
            _merit_college("open-direct", "Open Direct University", "Lucknow", "Uttar Pradesh",
                           26.8050, 81.0230, channel="DIRECT", stream="Commerce",
                           min_12=45, fee=180000, naac="A+", college_type="Private"),
        ],
    }
    return Dataset(payload)


BASE_PROFILE = {
    "marks_10": 90,
    "marks_12": 88,
    "exams": {"JEE_MAIN": {"rank": 15000}},
    "category": "GENERAL",
    "gender": "M",
    "domicile_state": "Uttar Pradesh",
    "home_lat": 28.4744,
    "home_lon": 77.4820,
}
