#!/usr/bin/env python3
"""
Merit- and direct-admission institutions for the FindYourCollege dataset.

Why this module exists
----------------------
The original seed assumed every Indian undergraduate seat is allocated on an
entrance-exam rank. That is true for B.Tech and MBBS and false for most of the
rest of Indian higher education: B.Com, B.Sc, BBA, BCA, BA and the integrated
teacher-education degrees are largely allocated on a class-12 merit list, and
many private institutions admit anyone clearing a minimum percentage. A student
who never sat JEE or NEET is not an edge case - they are the majority of
class-12 leavers - and the recommender has to have something to say to them.

Three admission regimes are represented here:

  EXAM_SCORE  the programme publishes a merit score per category, bounded by
              the maximum the paper carries. This is CUET-UG, and since the
              2022-23 cycle it is how every central university admits
  MERIT_12    the programme publishes a class-12 percentage cutoff per
              category, the way an exam-based programme publishes a closing
              rank. State universities and autonomous private colleges
  DIRECT      the programme admits anyone above a minimum eligibility mark, so
              there is no competitive cutoff to clear

A correction worth recording: Delhi University's class-12 percentage cutoffs -
the ones every news report used to quote, including the 100% SRCC cutoff - were
last published for the 2021-22 cycle. From 2022-23 DU admits entirely through
CUET-UG via CSAS, and what it publishes is a "minimum allocation score" per
college, programme and category. Class 12 marks survive only as eligibility
rules and as a tie-breaker. Modelling SRCC or St Stephen's as a percentage
merit list would therefore be describing an admission regime that no longer
exists. The same applies to BHU, JNU, AMU, Jamia and TISS.

CAVEAT ON THE SCORE SCALE: `score_max` is set to 1000 here, on the basis that a
DU CSAS merit score is the sum of four CUET subjects at 250 marks each. That
arithmetic is widely reported but could not be confirmed against an official
CSAS document, so it is carried as a per-programme data field rather than a
constant - verify it against a published "Minimum Allocation Score" PDF from
admission.uod.ac.in and correct the data, no code change needed.

Scale of the numbers
--------------------
Institution names, cities, states and approximate coordinates are real public
information. Every numeric value - cutoff percentages, fees, placement figures,
environment ratings, NIRF ranks - is a SYNTHETIC PLACEHOLDER, exactly as in the
exam-based half of the seed. Real merit cutoffs come from the admitting
authority: DU's CSAS portal, each state's Directorate of Higher Education, the
university's own admission page, and for the integrated teacher-education
programmes the NCET/NTA and university bulletins.

A note on teacher education
---------------------------
The plain two-year B.Ed is a *postgraduate* qualification: it requires a
completed bachelor's degree, so a class-12 student cannot apply for it and it
does not belong in a recommender aimed at class-12 leavers. The class-12-entry
routes into teaching are the four-year Integrated Teacher Education Programme
(ITEP, admitted through NCET) and the four-year Bachelor of Elementary
Education (B.El.Ed, admitted on merit or CUET). Those are what appear here.
"""

from __future__ import annotations

import random

YEARS = [2025, 2024, 2023]

# Percentage points a merit cutoff drops for each reserved category. Merit
# lists move in points, not multiples - a 96% general cutoff does not become
# 96 * 0.85 for SC, it becomes roughly 89%.
CATEGORY_DROP = {
    "GENERAL": 0.0,
    "EWS": 1.5,
    "OBC": 3.5,
    "SC": 8.0,
    "ST": 10.5,
    "PWD": 13.0,
}

MERIT_FLOOR_PERCENT = 40.0

# CUET-UG merit score scale. See the caveat in the module docstring.
CUET_SCORE_MAX = 1000.0
CUET_EXAM = "CUET_UG"

# Streams keyed by pool code.
POOL_STREAM = {
    "com": "Commerce",
    "sci": "Science",
    "bca": "Computer Applications",
    "arts": "Arts & Humanities",
    "edu": "Teacher Education",
}

# (branch name, branch code, short label, cutoff offset in points, fee factor)
#
# The short label is what a selection chip shows. The code is an identifier and
# reads like one - "BA_ECO" tells a seventeen-year-old nothing - while the full
# name is too long for a chip. Engineering and medical codes (CSE, ECE, MBBS)
# are genuine student shorthand and need no short label, so they carry none and
# the interface falls back to the code.
#
# The cutoff offset shifts a programme off its college's anchor: B.Com (Hons)
# at a Delhi college closes several points above its plain B.A. counterpart.
POOL_BRANCHES = {
    "com": [
        ("B.Com (Honours)", "BCOM_H", "B.Com (Hons)", +2.0, 1.00),
        ("B.Com (Programme)", "BCOM", "B.Com", -3.0, 0.90),
        ("Bachelor of Business Administration", "BBA", "BBA", +0.5, 1.35),
        ("Bachelor of Management Studies", "BMS", "BMS", +1.5, 1.30),
        ("B.A. (Honours) Economics", "BA_ECO", "Economics", +1.5, 1.05),
    ],
    "sci": [
        ("B.Sc (Honours) Computer Science", "BSC_CS", "Computer Science", +3.0, 1.25),
        ("B.Sc (Honours) Physics", "BSC_PHY", "Physics", +0.5, 1.00),
        ("B.Sc (Honours) Chemistry", "BSC_CHEM", "Chemistry", 0.0, 1.00),
        ("B.Sc (Honours) Mathematics", "BSC_MATH", "Mathematics", +1.0, 0.95),
        ("B.Sc Life Sciences", "BSC_LS", "Life Sciences", -3.5, 0.90),
    ],
    "bca": [
        ("Bachelor of Computer Applications", "BCA", "BCA", 0.0, 1.00),
        ("B.Sc Information Technology", "BSC_IT", "B.Sc IT", -2.0, 0.92),
        ("B.Sc Data Science", "BSC_DS", "Data Science", +2.5, 1.30),
    ],
    "arts": [
        ("B.A. (Honours) English", "BA_ENG", "English", +1.0, 1.00),
        ("B.A. (Honours) Political Science", "BA_POL", "Political Science", +0.5, 0.95),
        ("B.A. (Honours) History", "BA_HIST", "History", -1.5, 0.92),
        ("B.A. (Honours) Psychology", "BA_PSY", "Psychology", +3.0, 1.15),
        ("B.A. (Honours) Sociology", "BA_SOC", "Sociology", -1.0, 0.92),
    ],
    "edu": [
        ("B.El.Ed (Elementary Education)", "BELED", "B.El.Ed", 0.0, 1.00),
        ("ITEP B.A. B.Ed (Integrated)", "ITEP_BA", "ITEP (Arts)", -1.0, 1.05),
        ("ITEP B.Sc B.Ed (Integrated)", "ITEP_BSC", "ITEP (Science)", +0.5, 1.10),
    ],
}

DEGREE_BY_CODE = {
    "BCOM_H": "B.Com (Hons)", "BCOM": "B.Com", "BBA": "BBA", "BMS": "BMS",
    "BA_ECO": "B.A. (Hons)", "BSC_CS": "B.Sc (Hons)", "BSC_PHY": "B.Sc (Hons)",
    "BSC_CHEM": "B.Sc (Hons)", "BSC_MATH": "B.Sc (Hons)", "BSC_LS": "B.Sc",
    "BCA": "BCA", "BSC_IT": "B.Sc", "BSC_DS": "B.Sc",
    "BA_ENG": "B.A. (Hons)", "BA_POL": "B.A. (Hons)", "BA_HIST": "B.A. (Hons)",
    "BA_PSY": "B.A. (Hons)", "BA_SOC": "B.A. (Hons)",
    "BELED": "B.El.Ed", "ITEP_BA": "ITEP", "ITEP_BSC": "ITEP",
}

# How many programmes a college of each tier offers from its pool.
N_PROGRAMS_BY_TIER = {1: 5, 2: 4, 3: 3, 4: 3, 5: 2}

# Annual fee bands (INR) by family.
MERIT_FEE_BAND = {
    "du_college": (14000, 32000),        # central-university constituent colleges
    "state_college": (8000, 45000),      # state universities and their colleges
    "aided_college": (35000, 120000),    # grant-aided autonomous colleges
    "private_college": (120000, 380000), # self-financed private colleges
    "private_university": (180000, 560000),
    "deemed_university": (220000, 640000),
    "teacher_ed": (12000, 60000),
}

MERIT_HOSTEL_BAND = {
    "du_college": (30000, 75000),
    "state_college": (18000, 55000),
    "aided_college": (45000, 110000),
    "private_college": (85000, 180000),
    "private_university": (110000, 230000),
    "deemed_university": (120000, 260000),
    "teacher_ed": (22000, 60000),
}

# Placement bands by (pool, tier): (placed %, median LPA, avg LPA, highest LPA).
# These are deliberately far below the engineering bands. A B.Com or B.A.
# cohort is not campus-placed the way a B.Tech cohort is, and pretending
# otherwise would make every non-engineering programme look uncompetitive on
# the placement feature for the wrong reason.
MERIT_PLACEMENT_BAND = {
    ("com", 1): ((72, 88), (7.5, 11.5), (8.5, 13.0), (28, 60)),
    ("com", 2): ((55, 75), (4.5, 7.0), (5.0, 8.0), (14, 32)),
    ("com", 3): ((38, 60), (3.0, 4.8), (3.4, 5.4), (8, 18)),
    ("sci", 1): ((55, 75), (6.0, 9.5), (6.8, 10.5), (20, 45)),
    ("sci", 2): ((40, 62), (4.0, 6.0), (4.5, 7.0), (12, 26)),
    ("sci", 3): ((28, 50), (2.8, 4.2), (3.2, 4.8), (7, 15)),
    ("bca", 1): ((70, 86), (5.5, 8.5), (6.2, 9.5), (18, 38)),
    ("bca", 2): ((58, 78), (4.0, 6.0), (4.5, 6.8), (12, 26)),
    ("bca", 3): ((45, 68), (3.0, 4.5), (3.4, 5.2), (8, 18)),
    ("arts", 1): ((45, 68), (5.5, 8.5), (6.2, 9.5), (18, 40)),
    ("arts", 2): ((30, 52), (3.5, 5.2), (3.9, 6.0), (10, 22)),
    ("arts", 3): ((20, 40), (2.6, 3.8), (2.9, 4.4), (6, 13)),
    ("edu", 1): ((60, 82), (4.2, 6.5), (4.6, 7.2), (11, 20)),
    ("edu", 2): ((45, 68), (3.2, 4.8), (3.6, 5.4), (8, 15)),
    ("edu", 3): ((32, 55), (2.6, 3.8), (2.9, 4.3), (6, 11)),
}

MERIT_RECRUITERS = {
    "com": {
        1: ["Deloitte", "EY", "KPMG", "PwC", "Goldman Sachs", "Bain Capability Network",
            "HUL", "Nestle", "American Express"],
        2: ["Deloitte USI", "EY GDS", "Grant Thornton", "ICICI Bank", "HDFC Bank",
            "Genpact", "WNS", "Axis Bank"],
        3: ["Genpact", "WNS", "TCS BPS", "Infosys BPM", "HDFC Bank", "Bajaj Finserv",
            "Local CA firms", "Muthoot Finance"],
    },
    "sci": {
        1: ["TCS Research", "Indian Institute of Science (projects)", "Bharat Biotech",
            "Dr. Reddy's Laboratories", "Mu Sigma", "Fractal Analytics"],
        2: ["Syngene", "Biocon", "Thermo Fisher", "TCS", "Cognizant", "Piramal"],
        3: ["State laboratories", "School teaching", "Cipla (QC roles)", "Local pharma units",
            "TCS", "Concentrix"],
    },
    "bca": {
        1: ["Infosys", "TCS Digital", "Cognizant", "Zoho", "Deloitte", "Publicis Sapient"],
        2: ["Infosys", "Wipro", "HCLTech", "Capgemini", "Mphasis", "LTIMindtree"],
        3: ["TCS", "Wipro", "Tech Mahindra", "Concentrix", "HCLTech", "Local IT services"],
    },
    "arts": {
        1: ["Teach For India", "The Hindu", "Ipsos", "Nielsen", "Ogilvy", "Civil-services track"],
        2: ["Ipsos", "Kantar", "NGO sector", "Byju's", "Regional media", "Civil-services track"],
        3: ["School teaching", "State government services", "Local media", "NGO sector"],
    },
    "edu": {
        1: ["Delhi Public School group", "Kendriya Vidyalaya Sangathan", "Navodaya Vidyalaya Samiti",
            "The Shri Ram Schools", "Sanskriti School"],
        2: ["Kendriya Vidyalaya Sangathan", "State education service", "DAV group",
            "Ryan International", "Amity International"],
        3: ["State education service", "Private school chains", "District schools"],
    },
}

PLACEMENT_CONTEXT = {
    "com": "Commerce programmes: campus recruitment is concentrated in audit, banking and analytics roles.",
    "sci": "Science programmes: a large share of the cohort proceeds to postgraduate study rather than placement, so the placed percentage understates outcomes.",
    "bca": "Computer applications: IT services recruitment, typically below B.Tech CTC at the same institution.",
    "arts": "Arts and humanities: campus placement is limited and outcome data is sparse; many graduates enter postgraduate study, civil-services preparation or the public sector.",
    "edu": "Teacher education: placement is into school teaching posts; figures reflect school recruitment rather than corporate CTC.",
}


def minst(**kw):
    """One merit/direct-admission institution."""
    kw.setdefault("women_only", False)
    kw.setdefault("hostel_available", True)
    kw.setdefault("channel", "MERIT_12")
    kw.setdefault("nirf", None)
    kw.setdefault("min_12", 45)
    return kw


# ---------------------------------------------------------------------------
# Institutions. `anchor` is the college's general-category class-12 cutoff in
# its flagship programme; every other programme and category moves off it.
# For DIRECT-admission institutions `anchor` is unused and `min_12` is the bar.
# ---------------------------------------------------------------------------

MERIT_INSTITUTIONS = [
    # -------------------------- Commerce --------------------------
    minst(id="srcc-delhi", name="Shri Ram College of Commerce", short="SRCC Delhi",
          type="Government", city="New Delhi", state="Delhi", lat=28.6889, lon=77.2081,
          pool="com", tier=1, est=1926, nirf=6, naac="A++",
          channel="EXAM_SCORE", family="du_college", anchor=782, min_12=60),
    minst(id="lsr-delhi", name="Lady Shri Ram College for Women", short="LSR Delhi",
          type="Government", city="New Delhi", state="Delhi", lat=28.5640, lon=77.2500,
          pool="com", tier=1, est=1956, nirf=9, naac="A++",
          channel="EXAM_SCORE", family="du_college", anchor=770, min_12=60, women_only=True),
    minst(id="hindu-college-delhi", name="Hindu College, University of Delhi", short="Hindu College",
          type="Government", city="New Delhi", state="Delhi", lat=28.6870, lon=77.2120,
          pool="com", tier=1, est=1899, nirf=2, naac="A++",
          channel="EXAM_SCORE", family="du_college", anchor=775, min_12=60),
    minst(id="stxaviers-kolkata", name="St. Xavier's College, Kolkata", short="St. Xavier's Kolkata",
          type="Private", city="Kolkata", state="West Bengal", lat=22.5586, lon=88.3520,
          pool="com", tier=1, est=1860, nirf=13, naac="A++",
          family="aided_college", anchor=95.0, min_12=55),
    minst(id="loyola-chennai", name="Loyola College, Chennai", short="Loyola Chennai",
          type="Private", city="Chennai", state="Tamil Nadu", lat=13.0640, lon=80.2350,
          pool="com", tier=2, est=1925, nirf=16, naac="A++",
          family="aided_college", anchor=93.0, min_12=50),
    minst(id="hr-college-mumbai", name="H.R. College of Commerce and Economics", short="HR College Mumbai",
          type="Private", city="Mumbai", state="Maharashtra", lat=18.9320, lon=72.8250,
          pool="com", tier=2, est=1960, naac="A",
          family="aided_college", anchor=90.5, min_12=50),
    minst(id="symbiosis-sac-pune", name="Symbiosis College of Arts and Commerce", short="Symbiosis Pune",
          type="Private", city="Pune", state="Maharashtra", lat=18.5350, lon=73.8290,
          pool="com", tier=2, est=1983, naac="A+",
          family="private_college", anchor=88.0, min_12=50),
    minst(id="christ-bengaluru", name="CHRIST (Deemed to be University)", short="Christ Bengaluru",
          type="Deemed", city="Bengaluru", state="Karnataka", lat=12.9350, lon=77.6060,
          pool="com", tier=2, est=1969, nirf=62, naac="A+",
          family="deemed_university", anchor=89.0, min_12=50),

    # -------------------------- Science --------------------------
    minst(id="ststephens-delhi", name="St. Stephen's College, University of Delhi", short="St. Stephen's",
          type="Government", city="New Delhi", state="Delhi", lat=28.6880, lon=77.2110,
          pool="sci", tier=1, est=1881, nirf=11, naac="A++",
          channel="EXAM_SCORE", family="du_college", anchor=768, min_12=60),
    minst(id="miranda-house-delhi", name="Miranda House, University of Delhi", short="Miranda House",
          type="Government", city="New Delhi", state="Delhi", lat=28.6890, lon=77.2140,
          pool="sci", tier=1, est=1948, nirf=1, naac="A++",
          channel="EXAM_SCORE", family="du_college", anchor=752, min_12=60, women_only=True),
    minst(id="presidency-kolkata", name="Presidency University, Kolkata", short="Presidency Kolkata",
          type="Government", city="Kolkata", state="West Bengal", lat=22.5760, lon=88.3630,
          pool="sci", tier=1, est=1817, nirf=33, naac="A",
          family="state_college", anchor=93.5, min_12=55),
    minst(id="fergusson-pune", name="Fergusson College, Pune", short="Fergusson Pune",
          type="Private", city="Pune", state="Maharashtra", lat=18.5230, lon=73.8410,
          pool="sci", tier=2, est=1885, nirf=54, naac="A+",
          family="aided_college", anchor=89.0, min_12=50),
    minst(id="mcc-chennai", name="Madras Christian College", short="MCC Chennai",
          type="Private", city="Chennai", state="Tamil Nadu", lat=12.9230, lon=80.1220,
          pool="sci", tier=2, est=1837, nirf=29, naac="A++",
          family="aided_college", anchor=88.5, min_12=50),
    minst(id="mount-carmel-bengaluru", name="Mount Carmel College, Bengaluru", short="Mount Carmel",
          type="Private", city="Bengaluru", state="Karnataka", lat=12.9860, lon=77.5960,
          pool="sci", tier=2, est=1948, naac="A+",
          family="private_college", anchor=86.0, min_12=50, women_only=True),
    minst(id="banasthali-rajasthan", name="Banasthali Vidyapith", short="Banasthali Vidyapith",
          type="Deemed", city="Banasthali", state="Rajasthan", lat=26.4020, lon=75.8700,
          pool="sci", tier=3, est=1935, nirf=64, naac="A",
          family="deemed_university", anchor=76.0, min_12=50, women_only=True),
    minst(id="ravenshaw-cuttack", name="Ravenshaw University, Cuttack", short="Ravenshaw University",
          type="Government", city="Cuttack", state="Odisha", lat=20.4700, lon=85.8800,
          pool="sci", tier=3, est=1868, naac="A",
          family="state_college", anchor=74.0, min_12=45),

    # ------------------- Computer Applications -------------------
    minst(id="ipu-delhi", name="Guru Gobind Singh Indraprastha University", short="GGSIP University",
          type="Government", city="New Delhi", state="Delhi", lat=28.5940, lon=77.0290,
          pool="bca", tier=2, est=1998, nirf=87, naac="A++",
          channel="EXAM_SCORE", family="state_college", anchor=650, min_12=50),
    minst(id="sicsr-pune", name="Symbiosis Institute of Computer Studies and Research", short="SICSR Pune",
          type="Deemed", city="Pune", state="Maharashtra", lat=18.5120, lon=73.8300,
          pool="bca", tier=2, est=1985, naac="A+",
          family="deemed_university", anchor=84.0, min_12=50),
    minst(id="jain-bengaluru", name="JAIN (Deemed-to-be University)", short="JAIN Bengaluru",
          type="Deemed", city="Bengaluru", state="Karnataka", lat=12.9630, lon=77.5860,
          pool="bca", tier=3, est=1990, nirf=83, naac="A++",
          family="deemed_university", channel="DIRECT", min_12=50),
    minst(id="chandigarh-university", name="Chandigarh University", short="Chandigarh University",
          type="Private", city="Mohali", state="Punjab", lat=30.7700, lon=76.5760,
          pool="bca", tier=3, est=2012, nirf=32, naac="A+",
          family="private_university", channel="DIRECT", min_12=50),
    minst(id="lpu-phagwara", name="Lovely Professional University", short="LPU Phagwara",
          type="Private", city="Phagwara", state="Punjab", lat=31.2550, lon=75.7050,
          pool="bca", tier=3, est=2005, nirf=38, naac="A++",
          family="private_university", channel="DIRECT", min_12=50),
    minst(id="gls-ahmedabad", name="GLS University, Ahmedabad", short="GLS University",
          type="Private", city="Ahmedabad", state="Gujarat", lat=23.0250, lon=72.5660,
          pool="bca", tier=3, est=2015, naac="A",
          family="private_university", channel="DIRECT", min_12=45),

    # -------------------- Arts & Humanities ----------------------
    minst(id="jnu-delhi", name="Jawaharlal Nehru University", short="JNU Delhi",
          type="Government", city="New Delhi", state="Delhi", lat=28.5400, lon=77.1670,
          pool="arts", tier=1, est=1969, nirf=10, naac="A++",
          channel="EXAM_SCORE", family="state_college", anchor=720, min_12=50),
    minst(id="ashoka-sonipat", name="Ashoka University", short="Ashoka University",
          type="Private", city="Sonipat", state="Haryana", lat=28.9450, lon=77.1010,
          pool="arts", tier=1, est=2014, naac="A",
          family="private_university", anchor=92.0, min_12=55),
    minst(id="bhu-varanasi", name="Banaras Hindu University (Faculty of Arts)", short="BHU Arts",
          type="Government", city="Varanasi", state="Uttar Pradesh", lat=25.2680, lon=82.9910,
          pool="arts", tier=2, est=1916, nirf=5, naac="A++",
          channel="EXAM_SCORE", family="state_college", anchor=640, min_12=45),
    minst(id="amu-aligarh", name="Aligarh Muslim University", short="AMU Aligarh",
          type="Government", city="Aligarh", state="Uttar Pradesh", lat=27.9150, lon=78.0780,
          pool="arts", tier=2, est=1920, nirf=8, naac="A+",
          channel="EXAM_SCORE", family="state_college", anchor=620, min_12=45),
    minst(id="tiss-mumbai", name="Tata Institute of Social Sciences", short="TISS Mumbai",
          type="Deemed", city="Mumbai", state="Maharashtra", lat=19.0430, lon=72.8880,
          pool="arts", tier=1, est=1936, nirf=22, naac="A++",
          channel="EXAM_SCORE", family="deemed_university", anchor=700, min_12=50),
    minst(id="mgkvp-varanasi", name="Mahatma Gandhi Kashi Vidyapith", short="MGKVP Varanasi",
          type="Government", city="Varanasi", state="Uttar Pradesh", lat=25.3020, lon=82.9950,
          pool="arts", tier=3, est=1921, naac="B++",
          family="state_college", anchor=68.0, min_12=40),

    # ------------- Direct admission, non-technical -----------------
    # A student with a modest class-12 aggregate and no entrance exam still has
    # somewhere to go. Without these the recommender returns an empty list for
    # exactly the student it was extended to serve.
    minst(id="amity-lucknow", name="Amity University Uttar Pradesh, Lucknow Campus", short="Amity Lucknow",
          type="Private", city="Lucknow", state="Uttar Pradesh", lat=26.8050, lon=81.0230,
          pool="com", tier=3, est=2005, naac="A+",
          family="private_university", channel="DIRECT", min_12=50),
    minst(id="parul-vadodara", name="Parul University", short="Parul University",
          type="Private", city="Vadodara", state="Gujarat", lat=22.2880, lon=73.3640,
          pool="com", tier=3, est=2015, naac="A++",
          family="private_university", channel="DIRECT", min_12=45),
    minst(id="sage-bhopal", name="SAGE University, Bhopal", short="SAGE Bhopal",
          type="Private", city="Bhopal", state="Madhya Pradesh", lat=23.1790, lon=77.5090,
          pool="sci", tier=3, est=2017, naac="B++",
          family="private_university", channel="DIRECT", min_12=45),
    minst(id="mangalayatan-aligarh", name="Mangalayatan University", short="Mangalayatan Aligarh",
          type="Private", city="Aligarh", state="Uttar Pradesh", lat=27.7420, lon=78.1180,
          pool="arts", tier=3, est=2006, naac="B++",
          family="private_college", channel="DIRECT", min_12=40),
    minst(id="tmu-moradabad", name="Teerthanker Mahaveer University", short="TMU Moradabad",
          type="Private", city="Moradabad", state="Uttar Pradesh", lat=28.9560, lon=78.8200,
          pool="edu", tier=3, est=2008, naac="A",
          family="private_university", channel="DIRECT", min_12=45),

    # --------------------- Teacher Education ---------------------
    # Class-12-entry routes only: the two-year B.Ed is a postgraduate degree
    # and is deliberately absent.
    minst(id="cie-delhi", name="Central Institute of Education, University of Delhi", short="CIE Delhi",
          type="Government", city="New Delhi", state="Delhi", lat=28.6910, lon=77.2150,
          pool="edu", tier=1, est=1947, naac="A++",
          channel="EXAM_SCORE", family="teacher_ed", anchor=700, min_12=50),
    minst(id="gargi-delhi", name="Gargi College, University of Delhi", short="Gargi College",
          type="Government", city="New Delhi", state="Delhi", lat=28.5640, lon=77.2200,
          pool="edu", tier=2, est=1967, naac="A+",
          channel="EXAM_SCORE", family="teacher_ed", anchor=680, min_12=50, women_only=True),
    minst(id="rie-bhopal", name="Regional Institute of Education, Bhopal (NCERT)", short="RIE Bhopal",
          type="Government", city="Bhopal", state="Madhya Pradesh", lat=23.2130, lon=77.4340,
          pool="edu", tier=2, est=1963, naac="A",
          family="teacher_ed", anchor=82.0, min_12=50),
    minst(id="rie-mysuru", name="Regional Institute of Education, Mysuru (NCERT)", short="RIE Mysuru",
          type="Government", city="Mysuru", state="Karnataka", lat=12.3050, lon=76.6390,
          pool="edu", tier=3, est=1963, naac="A",
          family="teacher_ed", anchor=78.0, min_12=45),
]


# ---------------------------------------------------------------------------
# Generation
# ---------------------------------------------------------------------------

def _band(rng: random.Random, lo: float, hi: float, nd: int = 0):
    value = rng.uniform(lo, hi)
    return round(value, nd) if nd else int(round(value))


def cutoff_percent_12(rng: random.Random, anchor: float, offset: float) -> dict:
    """
    Class-12 merit cutoffs by year -> category.

    The same shape as `closing_ranks` in the exam-based generator - latest year
    first, one bucket per category - because merit lists are published in
    exactly that form. Only the units differ, and the eligibility filter is
    written to read either.
    """
    base = anchor + offset
    out = {}
    for i, year in enumerate(YEARS):
        # Cutoffs have drifted upward year on year in this synthetic model, so
        # older years sit slightly lower.
        year_base = base - 0.55 * i + rng.uniform(-0.4, 0.4)
        out[str(year)] = {
            category: round(
                max(MERIT_FLOOR_PERCENT, min(99.75, year_base - drop)), 2
            )
            for category, drop in CATEGORY_DROP.items()
        }
    return out


def cutoff_score(rng: random.Random, anchor: float, offset_points: float,
                 score_max: float = CUET_SCORE_MAX) -> dict:
    """
    Entrance-exam merit cutoffs by year -> category, on a bounded score scale.

    The same construction as `cutoff_percent_12`, with every quantity scaled
    from the percentage scale to the score scale. A branch offset of "+2
    points" on a 100-point percentage means "+20 points" on a 1000-mark score,
    and a category drop of 8 percentage points means 80 marks - so the relative
    spread between colleges, branches and categories is preserved when a
    college moves from one channel to the other.
    """
    scale = score_max / 100.0
    base = anchor + offset_points * scale
    out = {}
    for i, year in enumerate(YEARS):
        year_base = base - 5.5 * scale * i / 10.0 + rng.uniform(-4.0, 4.0)
        out[str(year)] = {
            category: round(max(0.0, min(score_max - 1, year_base - drop * scale)), 1)
            for category, drop in CATEGORY_DROP.items()
        }
    return out


def env_ratings(rng: random.Random, tier: int) -> dict:
    centre = {1: 4.35, 2: 3.95, 3: 3.60, 4: 3.30, 5: 3.00}[tier]

    def r(spread=0.45):
        return round(min(4.9, max(2.2, rng.gauss(centre, spread))), 1)

    return {
        "infrastructure": r(),
        "hostel_mess": r(0.6),
        "faculty_student_ratio": r(0.5),
        "safety": r(0.4),
        "extracurricular": r(0.5),
        "student_rating": r(0.35),
    }


def placement_block(rng: random.Random, pool: str, tier: int) -> dict:
    key = (pool, min(tier, 3))
    (p_lo, p_hi), (m_lo, m_hi), (a_lo, a_hi), (h_lo, h_hi) = MERIT_PLACEMENT_BAND[key]
    median = round(rng.uniform(m_lo, m_hi), 1)
    avg = round(max(median, rng.uniform(a_lo, a_hi)), 1)
    pool_recruiters = MERIT_RECRUITERS[pool][min(tier, 3)]
    return {
        "placement_percent": _band(rng, p_lo, p_hi),
        "median_package_lpa": median,
        "avg_package_lpa": avg,
        "highest_package_lpa": _band(rng, h_lo, h_hi),
        "top_recruiters": rng.sample(pool_recruiters, min(4, len(pool_recruiters))),
        "metrics_context": PLACEMENT_CONTEXT[pool],
    }


def build_programs(rng: random.Random, college: dict) -> list:
    pool = college["pool"]
    available = POOL_BRANCHES[pool]
    count = min(N_PROGRAMS_BY_TIER[college["tier"]], len(available))
    chosen = available[:count]

    fee_lo, fee_hi = MERIT_FEE_BAND[college["family"]]
    hostel_lo, hostel_hi = MERIT_HOSTEL_BAND[college["family"]]
    fee_anchor = rng.uniform(fee_lo, fee_hi)
    hostel_fee = _band(rng, hostel_lo, hostel_hi)
    channel = college["channel"]

    programs = []
    for name, code, short, cutoff_offset, fee_factor in chosen:
        annual_fee = int(round(fee_anchor * fee_factor / 500.0) * 500)
        admission = {
            "channel": channel,
            "exam": CUET_EXAM if channel == "EXAM_SCORE" else None,
            "quota_scheme": "STATE",
            "min_12_percent": {
                "general": college["min_12"],
                "reserved": max(35, college["min_12"] - 5),
                "subject_note": "Class 12 aggregate in the relevant subject group",
            },
        }
        if channel == "MERIT_12":
            admission["cutoff_percent_12"] = cutoff_percent_12(
                rng, college["anchor"], cutoff_offset
            )
        elif channel == "EXAM_SCORE":
            admission["score_max"] = CUET_SCORE_MAX
            admission["cutoff_score"] = cutoff_score(
                rng, college["anchor"], cutoff_offset
            )
        programs.append({
            "program_id": f"{college['id']}--{code.lower()}",
            "branch": name,
            "branch_code": code,
            "branch_short": short,
            "degree": DEGREE_BY_CODE[code],
            "duration_years": 4 if pool == "edu" else 3,
            "seats": _band(rng, 40, 220),
            "annual_fee_inr": annual_fee,
            "hostel_fee_inr": hostel_fee,
            "closing_ranks": {},
            "admission": admission,
            "data_source": "synthetic-placeholder",
        })
    return programs


def build_college(rng: random.Random, college: dict) -> dict:
    approvals = ["UGC"]
    if college["pool"] == "edu":
        approvals.append("NCTE")
    return {
        "college_id": college["id"],
        "name": college["name"],
        "short_name": college["short"],
        "type": college["type"],
        "city": college["city"],
        "state": college["state"],
        "location": {"lat": college["lat"], "lon": college["lon"], "geo_precision": "campus_approx"},
        "exam": CUET_EXAM if college["channel"] == "EXAM_SCORE" else None,
        "quota_scheme": "STATE",
        "established": college["est"],
        "stream": POOL_STREAM[college["pool"]],
        "accreditation": {
            "nirf_rank": college.get("nirf"),
            "naac_grade": college["naac"],
            "approvals": approvals,
        },
        "placement": placement_block(rng, college["pool"], college["tier"]),
        "environment": env_ratings(rng, college["tier"]),
        "hostel_available": college["hostel_available"],
        "women_only": college["women_only"],
        "female_supernumerary_seats": False,
        "min_12_percent": {
            "general": college["min_12"],
            "reserved": max(35, college["min_12"] - 5),
            "subject_note": "Class 12 aggregate in the relevant subject group",
        },
        "tier_hint": college["tier"],
        "programs": build_programs(rng, college),
        "data_source": "synthetic-placeholder",
    }


def build_all(rng: random.Random) -> list:
    return [build_college(rng, c) for c in MERIT_INSTITUTIONS]
