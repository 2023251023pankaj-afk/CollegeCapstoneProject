"""Request/response models for the recommendation service (Pydantic v2)."""

from __future__ import annotations

from typing import Dict, List, Optional

from pydantic import BaseModel, Field, field_validator

from .config import DEFAULT_K

Category = str  # GENERAL | EWS | OBC | SC | ST | PWD
Exam = str      # JEE_MAIN | JEE_ADVANCED | NEET_UG | STATE_CET | CUET_UG

# The same lists the Node API validates against (server/src/services/profileInput.js).
# Checked here too, so a direct call cannot pass "XYZ" and quietly be ranked as GENERAL.
CATEGORIES = ("GENERAL", "EWS", "OBC", "SC", "ST", "PWD")
EXAMS = ("JEE_MAIN", "JEE_ADVANCED", "NEET_UG", "STATE_CET", "CUET_UG")

# The six factors, in matrix-column order. Every part of the pipeline - the
# feature matrix, the weight vector and the explanation layer - uses this order.
FEATURE_ORDER = [
    "cutoff_safety",
    "distance",
    "fees",
    "placement",
    "environment",
    "reputation",
]

FEATURE_LABELS = {
    "cutoff_safety": "admission safety",
    "distance": "distance from home",
    "fees": "affordability",
    "placement": "placements",
    "environment": "campus environment",
    "reputation": "ranking and accreditation",
}


class ExamScore(BaseModel):
    rank: Optional[int] = Field(default=None, ge=1, description="Category-neutral (common) rank")
    percentile: Optional[float] = Field(default=None, ge=0, le=100)
    score: Optional[float] = Field(default=None)


class StudentProfile(BaseModel):
    marks_10: Optional[float] = Field(default=None, ge=0, le=100)
    marks_12: Optional[float] = Field(default=None, ge=0, le=100)
    exams: Dict[Exam, ExamScore] = Field(default_factory=dict)

    category: Category = "GENERAL"
    pwd: bool = False
    gender: Optional[str] = Field(default=None, description="M | F | O")
    domicile_state: Optional[str] = None

    home_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    home_lon: Optional[float] = Field(default=None, ge=-180, le=180)
    home_city: Optional[str] = None

    family_income_lpa: Optional[float] = Field(default=None, ge=0)

    @field_validator("category", mode="before")
    @classmethod
    def _known_category(cls, value):
        text = str(value or "GENERAL").strip().upper()
        if text not in CATEGORIES:
            raise ValueError(f"category must be one of {', '.join(CATEGORIES)}")
        return text

    @field_validator("exams", mode="before")
    @classmethod
    def _known_exams(cls, value):
        if not value:
            return {}
        unknown = [name for name in value if str(name).strip().upper() not in EXAMS]
        if unknown:
            raise ValueError(f"unknown exam {unknown[0]!r}; expected one of {', '.join(EXAMS)}")
        return {str(name).strip().upper(): score for name, score in value.items()}


class Preferences(BaseModel):
    branches: List[str] = Field(default_factory=list, description="Branch codes, e.g. CSE, ECE")
    degrees: List[str] = Field(default_factory=list)
    streams: List[str] = Field(default_factory=list, description="Engineering | Medical")
    college_types: List[str] = Field(default_factory=list, description="Government | Private | Deemed")
    preferred_states: List[str] = Field(default_factory=list)

    max_annual_fee_inr: Optional[float] = Field(default=None, ge=0)
    max_distance_km: Optional[float] = Field(default=None, gt=0)
    hostel_required: bool = False

    strict_branch: bool = True
    strict_states: bool = False


class Weights(BaseModel):
    """Priority sliders, 1 (don't care) to 5 (matters most)."""

    cutoff_safety: float = Field(default=3, ge=0, le=5)
    distance: float = Field(default=3, ge=0, le=5)
    fees: float = Field(default=3, ge=0, le=5)
    placement: float = Field(default=3, ge=0, le=5)
    environment: float = Field(default=3, ge=0, le=5)
    reputation: float = Field(default=3, ge=0, le=5)

    def as_list(self) -> List[float]:
        return [getattr(self, name) for name in FEATURE_ORDER]


class RecommendRequest(BaseModel):
    profile: StudentProfile
    preferences: Preferences = Field(default_factory=Preferences)
    weights: Weights = Field(default_factory=Weights)
    k: int = Field(default=DEFAULT_K, ge=1, le=100)
    include_reach: bool = True
    explain: bool = True
    max_per_college: int = Field(
        default=2, ge=0, le=20,
        description="Diversity cap: at most this many programmes from the same college. 0 disables the cap.",
    )


class FactorBreakdown(BaseModel):
    cutoff_safety: float
    distance: float
    fees: float
    placement: float
    environment: float
    reputation: float


class Recommendation(BaseModel):
    program_id: str
    college_id: str
    name: str
    short_name: str
    city: str
    state: str
    type: str
    stream: str
    exam: str

    branch: str
    branch_code: str
    branch_short: Optional[str] = None  # what to print instead of a code like BA_ECO
    degree: str
    duration_years: float

    match_score: float
    rank_status: str            # Safe | Match | Reach
    knn_distance: float

    admission_channel: str = "EXAM_RANK"

    your_rank: Optional[int] = None
    rank_source: Optional[str] = None
    closing_rank: Optional[int] = None
    quota: Optional[str] = None
    category_used: Optional[str] = None

    your_marks_12: Optional[float] = None
    cutoff_percent_12: Optional[float] = None

    # Score admission (CUET-UG): the merit score that closed allocation, the
    # student's own, and the maximum the scale runs to - which differs by
    # admitting body, so it travels with the result.
    your_score: Optional[float] = None
    score_source: Optional[str] = None
    cutoff_score: Optional[float] = None
    score_max: Optional[float] = None

    distance_km: Optional[float] = None
    annual_fee_inr: int
    hostel_fee_inr: int
    first_year_cost_inr: int

    placement_percent: Optional[float] = None
    median_package_lpa: Optional[float] = None
    highest_package_lpa: Optional[float] = None
    environment_rating: Optional[float] = None
    nirf_rank: Optional[int] = None
    naac_grade: Optional[str] = None

    factors: FactorBreakdown
    why: List[str] = Field(default_factory=list)
    tradeoff: Optional[str] = None
    flags: List[str] = Field(default_factory=list)


class RecommendMeta(BaseModel):
    k: int
    total_programs: int
    eligible_programs: int
    returned: int
    weights_normalised: Dict[str, float]
    filtered_out: Dict[str, int]
    exam_used: Optional[str] = None
    max_per_college: int = 0
    notes: List[str] = Field(default_factory=list)


class RecommendResponse(BaseModel):
    results: List[Recommendation]
    meta: RecommendMeta


class SimilarResponse(BaseModel):
    program_id: str
    neighbours: List[Dict]
