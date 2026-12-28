#!/usr/bin/env python3
"""
FindYourCollege - seed dataset generator
========================================

Builds `colleges.sample.json` and `counseling_events.json`, the development
dataset used by the ML service and by the API's database seeder.

IMPORTANT - DATA PROVENANCE
---------------------------
Institution names, cities, states and approximate coordinates are real public
information. Every NUMBER in this dataset (closing ranks, fees, placement
figures, environment ratings, NIRF ranks) is a SYNTHETIC PLACEHOLDER produced
by the deterministic generator below. The values are plausible in shape and
ordering so the recommender can be developed and demonstrated, but they are
NOT official admission data and must not be presented as such.

Before any real-world use, replace this file's output with official data:
  * JEE Main / JEE Advanced seat allocation .... JoSAA / CSAB archives
  * NEET UG counselling cutoffs ................ MCC (Medical Counselling Committee)
  * State quota cutoffs ........................ the relevant state CET authority
  * Fees, placement reports .................... each institute's official site
  * Rankings / accreditation ................... NIRF, NAAC, AICTE / UGC

`ingest_csv.py` in this folder imports real data from CSV into the same schema,
so nothing downstream has to change when you swap the dataset.

Usage:
    python3 generate_dataset.py            # writes both JSON files
    python3 generate_dataset.py --seed 7   # different (still reproducible) draw
"""

from __future__ import annotations

import argparse
import json
import random
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import merit_admission
import kaggle_reviews
import official_fees

GENERATOR_VERSION = "1.1.0"
HERE = Path(__file__).resolve().parent

# Cutoff years present in the dataset, newest first.
YEARS = [2025, 2024, 2023]

# --------------------------------------------------------------------------
# Reference tables
# --------------------------------------------------------------------------

# Category multipliers applied to the GENERAL closing rank. A larger multiplier
# means a numerically larger (i.e. easier) closing rank, which is how reserved
# category cutoffs behave in real counselling data.
CATEGORY_MULTIPLIER = {
    "GENERAL": 1.00,
    "EWS": 1.45,
    "OBC": 2.10,
    "SC": 5.00,
    "ST": 8.50,
    "PWD": 18.00,  # approximation: real PwD ranks come from a separate rank list
}

# No closing rank can be larger than the number of candidates ranked in that
# exam. The category multipliers above, applied to a weak tier on a home-state
# quota, produced PwD closing ranks of 13 lakh and more - more than everyone who
# sits JEE Main. Clamp to a plausible ceiling per exam (synthetic placeholders,
# like every other number here).
EXAM_RANK_CEILING = {
    "JEE_ADVANCED": 180_000,
    "JEE_MAIN": 1_000_000,
    "NEET_UG": 1_200_000,
    "STATE_CET": 400_000,
}

# Quota multipliers. "AI" = All India (single list), "HS" = home state,
# "OS" = other state. For NITs the home-state list closes at a larger rank;
# for state government colleges the out-of-state (all-India) list is far tighter.
QUOTA_MULTIPLIER = {
    "AI": {"AI": 1.00},
    "NIT": {"HS": 1.90, "OS": 1.00},
    "STATE": {"HS": 1.00, "OS": 0.30},
}

# Base GENERAL closing rank for the most competitive branch at each tier.
BASE_RANK = {
    "JEE_ADVANCED": {1: 120, 2: 1500, 3: 5200},
    "JEE_MAIN": {1: 1200, 2: 8000, 3: 26000, 4: 62000, 5: 155000},
    "NEET_UG": {1: 150, 2: 2200, 3: 13000, 4: 45000},
    "STATE_CET": {1: 600, 2: 3200, 3: 13000, 4: 42000},
}

# (name, code, rank_factor, fee_factor) - rank_factor scales the branch's
# closing rank relative to the college's most competitive branch.
ENG_BRANCHES = [
    ("Computer Science and Engineering", "CSE", 1.00, 1.00),
    ("Artificial Intelligence and Data Science", "AI-DS", 1.18, 1.05),
    ("Information Technology", "IT", 1.32, 0.98),
    ("Electronics and Communication Engineering", "ECE", 1.85, 0.95),
    ("Electrical and Electronics Engineering", "EEE", 2.60, 0.92),
    ("Mechanical Engineering", "ME", 3.40, 0.90),
    ("Chemical Engineering", "CHE", 4.00, 0.90),
    ("Civil Engineering", "CE", 4.60, 0.88),
    ("Biotechnology", "BT", 5.00, 0.92),
    ("Metallurgical and Materials Engineering", "MME", 5.30, 0.88),
]

MED_BRANCHES = [
    ("Bachelor of Medicine and Bachelor of Surgery", "MBBS", 1.00, 1.00),
    ("Bachelor of Dental Surgery", "BDS", 3.60, 0.55),
]

CORE_ENG = ["CSE", "ECE", "ME", "CE"]
EXTRA_ENG_BY_TIER = {
    1: ["AI-DS", "IT", "EEE", "CHE", "MME", "BT"],
    2: ["AI-DS", "IT", "EEE", "CHE", "BT"],
    3: ["AI-DS", "IT", "EEE"],
    4: ["AI-DS", "IT"],
    5: ["IT"],
}
N_EXTRA_BY_TIER = {1: 4, 2: 3, 3: 2, 4: 2, 5: 1}

# Annual tuition fee bands (INR) by institution family.
FEE_BAND = {
    "iit": (200000, 260000),
    "nit": (125000, 190000),
    "iiit": (200000, 380000),
    "gfti": (60000, 200000),
    "private_eng": (185000, 480000),
    "govt_med": (6000, 95000),
    "private_med": (900000, 2400000),
}

HOSTEL_FEE_BAND = {
    "iit": (28000, 60000),
    "nit": (32000, 70000),
    "iiit": (45000, 95000),
    "gfti": (25000, 65000),
    "private_eng": (95000, 210000),
    "govt_med": (18000, 60000),
    "private_med": (140000, 320000),
}

# Placement bands by tier: (placement %, median LPA, avg LPA, highest LPA)
PLACEMENT_BAND = {
    1: ((88, 98), (14.0, 22.0), (17.0, 26.0), (80, 220)),
    2: ((82, 94), (8.5, 14.0), (10.0, 16.5), (42, 95)),
    3: ((70, 89), (5.0, 9.0), (6.0, 10.5), (22, 55)),
    4: ((58, 80), (3.6, 6.2), (4.2, 7.5), (12, 34)),
    5: ((48, 72), (3.0, 5.0), (3.4, 6.0), (8, 22)),
}

RECRUITER_POOL = {
    1: ["Google", "Microsoft", "Goldman Sachs", "Qualcomm", "Texas Instruments",
        "Adobe", "Uber", "Rubrik", "Tower Research", "Da Vinci Derivatives"],
    2: ["Microsoft", "Amazon", "Oracle", "Cisco", "Samsung R&D", "Deloitte",
        "JP Morgan", "Zoho", "Bosch", "Siemens"],
    3: ["TCS Digital", "Infosys", "Wipro", "Cognizant", "Capgemini", "L&T",
        "Tech Mahindra", "Accenture", "IBM", "Mahindra"],
    4: ["TCS", "Infosys", "Wipro", "HCLTech", "Byju's", "Jaro Education",
        "Hexaware", "Mphasis", "LTIMindtree"],
    5: ["TCS", "Infosys", "Wipro", "Concentrix", "Teleperformance", "Zomato",
        "Paytm", "Local engineering firms"],
}

MED_RECRUITER_POOL = ["Apollo Hospitals", "Fortis Healthcare", "AIIMS residency",
                      "Max Healthcare", "Manipal Hospitals", "State health service",
                      "Medanta", "Narayana Health"]

# --------------------------------------------------------------------------
# Institutions - real names / places, synthetic metrics.
# quota_scheme: which QUOTA_MULTIPLIER table applies.
# family: which fee band applies.
# --------------------------------------------------------------------------

def inst(**kw):
    kw.setdefault("women_only", False)
    kw.setdefault("female_supernumerary", False)
    kw.setdefault("hostel_available", True)
    kw.setdefault("pool", "eng")
    kw.setdefault("quota_scheme", "AI")
    kw.setdefault("family", "private_eng")
    return kw


INSTITUTIONS = [
    # ---------------- IITs (JEE Advanced, single All-India list) ----------------
    inst(id="iit-bombay", name="Indian Institute of Technology Bombay", short="IIT Bombay",
         type="Government", city="Mumbai", state="Maharashtra", lat=19.1334, lon=72.9133,
         exam="JEE_ADVANCED", tier=1, est=1958, nirf=3, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-delhi", name="Indian Institute of Technology Delhi", short="IIT Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.5450, lon=77.1926,
         exam="JEE_ADVANCED", tier=1, est=1961, nirf=2, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-madras", name="Indian Institute of Technology Madras", short="IIT Madras",
         type="Government", city="Chennai", state="Tamil Nadu", lat=12.9915, lon=80.2337,
         exam="JEE_ADVANCED", tier=1, est=1959, nirf=1, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-kanpur", name="Indian Institute of Technology Kanpur", short="IIT Kanpur",
         type="Government", city="Kanpur", state="Uttar Pradesh", lat=26.5123, lon=80.2329,
         exam="JEE_ADVANCED", tier=1, est=1959, nirf=4, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-kharagpur", name="Indian Institute of Technology Kharagpur", short="IIT Kharagpur",
         type="Government", city="Kharagpur", state="West Bengal", lat=22.3149, lon=87.3105,
         exam="JEE_ADVANCED", tier=1, est=1951, nirf=5, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-roorkee", name="Indian Institute of Technology Roorkee", short="IIT Roorkee",
         type="Government", city="Roorkee", state="Uttarakhand", lat=29.8650, lon=77.8964,
         exam="JEE_ADVANCED", tier=2, est=1847, nirf=6, naac="A++",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-guwahati", name="Indian Institute of Technology Guwahati", short="IIT Guwahati",
         type="Government", city="Guwahati", state="Assam", lat=26.1878, lon=91.6916,
         exam="JEE_ADVANCED", tier=2, est=1994, nirf=7, naac="A+",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-hyderabad", name="Indian Institute of Technology Hyderabad", short="IIT Hyderabad",
         type="Government", city="Sangareddy", state="Telangana", lat=17.5926, lon=78.1223,
         exam="JEE_ADVANCED", tier=2, est=2008, nirf=8, naac="A+",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-bhu", name="Indian Institute of Technology (BHU) Varanasi", short="IIT BHU",
         type="Government", city="Varanasi", state="Uttar Pradesh", lat=25.2677, lon=82.9913,
         exam="JEE_ADVANCED", tier=2, est=1919, nirf=11, naac="A+",
         quota_scheme="AI", family="iit", female_supernumerary=True),
    inst(id="iit-indore", name="Indian Institute of Technology Indore", short="IIT Indore",
         type="Government", city="Indore", state="Madhya Pradesh", lat=22.5200, lon=75.9200,
         exam="JEE_ADVANCED", tier=3, est=2009, nirf=14, naac="A+",
         quota_scheme="AI", family="iit", female_supernumerary=True),

    # ---------------- NITs (JEE Main, home-state / other-state lists) ----------------
    inst(id="nit-trichy", name="National Institute of Technology Tiruchirappalli", short="NIT Trichy",
         type="Government", city="Tiruchirappalli", state="Tamil Nadu", lat=10.7590, lon=78.8149,
         exam="JEE_MAIN", tier=1, est=1964, nirf=9, naac="A++",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-surathkal", name="National Institute of Technology Karnataka, Surathkal", short="NIT Surathkal",
         type="Government", city="Mangaluru", state="Karnataka", lat=13.0108, lon=74.7943,
         exam="JEE_MAIN", tier=1, est=1960, nirf=13, naac="A+",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-warangal", name="National Institute of Technology Warangal", short="NIT Warangal",
         type="Government", city="Warangal", state="Telangana", lat=17.9833, lon=79.5300,
         exam="JEE_MAIN", tier=1, est=1959, nirf=21, naac="A++",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-rourkela", name="National Institute of Technology Rourkela", short="NIT Rourkela",
         type="Government", city="Rourkela", state="Odisha", lat=22.2530, lon=84.9010,
         exam="JEE_MAIN", tier=2, est=1961, nirf=19, naac="A+",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-calicut", name="National Institute of Technology Calicut", short="NIT Calicut",
         type="Government", city="Kozhikode", state="Kerala", lat=11.3210, lon=75.9340,
         exam="JEE_MAIN", tier=2, est=1961, nirf=25, naac="A+",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="mnnit-allahabad", name="Motilal Nehru National Institute of Technology Allahabad", short="MNNIT Allahabad",
         type="Government", city="Prayagraj", state="Uttar Pradesh", lat=25.4920, lon=81.8640,
         exam="JEE_MAIN", tier=2, est=1961, nirf=52, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="mnit-jaipur", name="Malaviya National Institute of Technology Jaipur", short="MNIT Jaipur",
         type="Government", city="Jaipur", state="Rajasthan", lat=26.8630, lon=75.8100,
         exam="JEE_MAIN", tier=2, est=1963, nirf=46, naac="A+",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="vnit-nagpur", name="Visvesvaraya National Institute of Technology Nagpur", short="VNIT Nagpur",
         type="Government", city="Nagpur", state="Maharashtra", lat=21.1250, lon=79.0490,
         exam="JEE_MAIN", tier=2, est=1960, nirf=44, naac="A+",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="svnit-surat", name="Sardar Vallabhbhai National Institute of Technology Surat", short="SVNIT Surat",
         type="Government", city="Surat", state="Gujarat", lat=21.1640, lon=72.7840,
         exam="JEE_MAIN", tier=3, est=1961, nirf=68, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-kurukshetra", name="National Institute of Technology Kurukshetra", short="NIT Kurukshetra",
         type="Government", city="Kurukshetra", state="Haryana", lat=29.9470, lon=76.8180,
         exam="JEE_MAIN", tier=3, est=1963, nirf=61, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="manit-bhopal", name="Maulana Azad National Institute of Technology Bhopal", short="MANIT Bhopal",
         type="Government", city="Bhopal", state="Madhya Pradesh", lat=23.2140, lon=77.4080,
         exam="JEE_MAIN", tier=3, est=1960, nirf=79, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-durgapur", name="National Institute of Technology Durgapur", short="NIT Durgapur",
         type="Government", city="Durgapur", state="West Bengal", lat=23.5490, lon=87.2930,
         exam="JEE_MAIN", tier=3, est=1960, nirf=71, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-delhi", name="National Institute of Technology Delhi", short="NIT Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.8140, lon=77.1000,
         exam="JEE_MAIN", tier=3, est=2010, nirf=88, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-patna", name="National Institute of Technology Patna", short="NIT Patna",
         type="Government", city="Patna", state="Bihar", lat=25.6200, lon=85.1720,
         exam="JEE_MAIN", tier=3, est=1886, nirf=92, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),
    inst(id="nit-silchar", name="National Institute of Technology Silchar", short="NIT Silchar",
         type="Government", city="Silchar", state="Assam", lat=24.7580, lon=92.7930,
         exam="JEE_MAIN", tier=4, est=1967, nirf=104, naac="A",
         quota_scheme="NIT", family="nit", female_supernumerary=True),

    # ---------------- IIITs ----------------
    inst(id="iiit-allahabad", name="Indian Institute of Information Technology Allahabad", short="IIIT Allahabad",
         type="Government", city="Prayagraj", state="Uttar Pradesh", lat=25.4300, lon=81.7700,
         exam="JEE_MAIN", tier=1, est=1999, nirf=84, naac="A",
         quota_scheme="AI", family="iiit", female_supernumerary=True),
    inst(id="iiit-delhi", name="Indraprastha Institute of Information Technology Delhi", short="IIIT Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.5450, lon=77.2730,
         exam="JEE_MAIN", tier=1, est=2008, nirf=87, naac="A",
         quota_scheme="STATE", family="iiit"),
    inst(id="iiitm-gwalior", name="Atal Bihari Vajpayee Indian Institute of Information Technology and Management Gwalior",
         short="ABV-IIITM Gwalior", type="Government", city="Gwalior", state="Madhya Pradesh",
         lat=26.2500, lon=78.1770, exam="JEE_MAIN", tier=2, est=1997, nirf=101, naac="A",
         quota_scheme="AI", family="iiit", female_supernumerary=True),
    inst(id="iiitdm-jabalpur", name="Indian Institute of Information Technology, Design and Manufacturing Jabalpur",
         short="IIITDM Jabalpur", type="Government", city="Jabalpur", state="Madhya Pradesh",
         lat=23.1830, lon=80.0250, exam="JEE_MAIN", tier=3, est=2005, nirf=118, naac="A",
         quota_scheme="AI", family="iiit", female_supernumerary=True),
    inst(id="iiit-lucknow", name="Indian Institute of Information Technology Lucknow", short="IIIT Lucknow",
         type="Government", city="Lucknow", state="Uttar Pradesh", lat=26.8000, lon=81.0200,
         exam="JEE_MAIN", tier=2, est=2015, nirf=126, naac="A",
         quota_scheme="AI", family="iiit", female_supernumerary=True),

    # ---------------- GFTIs / state government engineering ----------------
    # Delhi has no engineering CET: DTU and NSUT admit on the JEE Main common
    # rank through JAC Delhi, with 85% of seats for the Delhi region.
    inst(id="dtu-delhi", name="Delhi Technological University", short="DTU Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.7500, lon=77.1170,
         exam="JEE_MAIN", tier=1, est=1941, nirf=29, naac="A+",
         quota_scheme="STATE", family="gfti"),
    inst(id="nsut-delhi", name="Netaji Subhas University of Technology", short="NSUT Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.6100, lon=77.0370,
         exam="JEE_MAIN", tier=2, est=1983, nirf=58, naac="A",
         quota_scheme="STATE", family="gfti"),
    inst(id="bit-mesra", name="Birla Institute of Technology, Mesra", short="BIT Mesra",
         type="Deemed", city="Ranchi", state="Jharkhand", lat=23.4120, lon=85.4400,
         exam="JEE_MAIN", tier=2, est=1955, nirf=64, naac="A",
         quota_scheme="AI", family="private_eng"),
    inst(id="jmi-delhi", name="Jamia Millia Islamia", short="Jamia Millia Islamia",
         type="Government", city="New Delhi", state="Delhi", lat=28.5620, lon=77.2800,
         exam="JEE_MAIN", tier=3, est=1920, nirf=35, naac="A+",
         quota_scheme="AI", family="gfti"),
    inst(id="coep-pune", name="College of Engineering Pune Technological University", short="COEP Pune",
         type="Government", city="Pune", state="Maharashtra", lat=18.5290, lon=73.8560,
         exam="STATE_CET", tier=2, est=1854, nirf=76, naac="A",
         quota_scheme="STATE", family="gfti"),
    inst(id="vjti-mumbai", name="Veermata Jijabai Technological Institute", short="VJTI Mumbai",
         type="Government", city="Mumbai", state="Maharashtra", lat=19.0220, lon=72.8560,
         exam="STATE_CET", tier=2, est=1887, nirf=82, naac="A",
         quota_scheme="STATE", family="gfti"),
    inst(id="psg-coimbatore", name="PSG College of Technology", short="PSG Tech",
         type="Private", city="Coimbatore", state="Tamil Nadu", lat=11.0240, lon=77.0020,
         exam="STATE_CET", tier=2, est=1951, nirf=63, naac="A+",
         quota_scheme="STATE", family="private_eng"),

    # ---------------- Private / deemed engineering ----------------
    inst(id="vit-vellore", name="Vellore Institute of Technology", short="VIT Vellore",
         type="Deemed", city="Vellore", state="Tamil Nadu", lat=12.9700, lon=79.1590,
         exam="JEE_MAIN", tier=2, est=1984, nirf=11, naac="A++",
         quota_scheme="AI", family="private_eng"),
    inst(id="srm-ktr", name="SRM Institute of Science and Technology, Kattankulathur", short="SRM KTR",
         type="Deemed", city="Chengalpattu", state="Tamil Nadu", lat=12.8230, lon=80.0440,
         exam="JEE_MAIN", tier=3, est=1985, nirf=28, naac="A++",
         quota_scheme="AI", family="private_eng"),
    inst(id="thapar-patiala", name="Thapar Institute of Engineering and Technology", short="Thapar Patiala",
         type="Deemed", city="Patiala", state="Punjab", lat=30.3560, lon=76.3640,
         exam="JEE_MAIN", tier=3, est=1956, nirf=29, naac="A+",
         quota_scheme="AI", family="private_eng"),
    inst(id="mit-manipal", name="Manipal Institute of Technology", short="MIT Manipal",
         type="Deemed", city="Manipal", state="Karnataka", lat=13.3520, lon=74.7930,
         exam="JEE_MAIN", tier=3, est=1957, nirf=45, naac="A++",
         quota_scheme="AI", family="private_eng"),
    inst(id="lnmiit-jaipur", name="The LNM Institute of Information Technology", short="LNMIIT Jaipur",
         type="Private", city="Jaipur", state="Rajasthan", lat=26.9350, lon=75.9240,
         exam="JEE_MAIN", tier=3, est=2003, nirf=151, naac="A",
         quota_scheme="AI", family="private_eng"),
    inst(id="pes-bengaluru", name="PES University", short="PES University",
         type="Private", city="Bengaluru", state="Karnataka", lat=12.9350, lon=77.5350,
         exam="STATE_CET", tier=3, est=1972, nirf=163, naac="A",
         quota_scheme="STATE", family="private_eng"),
    inst(id="rvce-bengaluru", name="RV College of Engineering", short="RVCE Bengaluru",
         type="Private", city="Bengaluru", state="Karnataka", lat=12.9240, lon=77.4990,
         exam="STATE_CET", tier=3, est=1963, nirf=99, naac="A+",
         quota_scheme="STATE", family="private_eng"),
    inst(id="amity-noida", name="Amity University Noida", short="Amity Noida",
         type="Private", city="Noida", state="Uttar Pradesh", lat=28.5450, lon=77.3340,
         exam="JEE_MAIN", tier=4, est=2005, nirf=142, naac="A+",
         quota_scheme="AI", family="private_eng"),
    inst(id="sharda-greater-noida", name="Sharda University", short="Sharda University",
         type="Private", city="Greater Noida", state="Uttar Pradesh", lat=28.4740, lon=77.4820,
         exam="JEE_MAIN", tier=4, est=2009, nirf=178, naac="A+",
         quota_scheme="AI", family="private_eng"),
    inst(id="bennett-greater-noida", name="Bennett University", short="Bennett University",
         type="Private", city="Greater Noida", state="Uttar Pradesh", lat=28.4500, lon=77.5840,
         exam="JEE_MAIN", tier=4, est=2016, nirf=186, naac="A",
         quota_scheme="AI", family="private_eng"),
    inst(id="galgotias-greater-noida", name="Galgotias University", short="Galgotias University",
         type="Private", city="Greater Noida", state="Uttar Pradesh", lat=28.3670, lon=77.5410,
         exam="JEE_MAIN", tier=5, est=2011, nirf=201, naac="A+",
         quota_scheme="AI", family="private_eng"),

    # ---------------- Medical (NEET UG) ----------------
    inst(id="aiims-delhi", name="All India Institute of Medical Sciences, New Delhi", short="AIIMS Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.5670, lon=77.2100,
         exam="NEET_UG", tier=1, est=1956, nirf=1, naac="A++",
         quota_scheme="AI", family="govt_med", pool="med"),
    inst(id="mamc-delhi", name="Maulana Azad Medical College", short="MAMC Delhi",
         type="Government", city="New Delhi", state="Delhi", lat=28.6390, lon=77.2340,
         exam="NEET_UG", tier=1, est=1958, nirf=12, naac="A+",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="lhmc-delhi", name="Lady Hardinge Medical College", short="Lady Hardinge MC",
         type="Government", city="New Delhi", state="Delhi", lat=28.6360, lon=77.2090,
         exam="NEET_UG", tier=1, est=1916, nirf=24, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med", women_only=True),
    inst(id="jipmer-puducherry", name="Jawaharlal Institute of Postgraduate Medical Education and Research",
         short="JIPMER Puducherry", type="Government", city="Puducherry", state="Puducherry",
         lat=11.9540, lon=79.7950, exam="NEET_UG", tier=1, est=1823, nirf=6, naac="A+",
         quota_scheme="AI", family="govt_med", pool="med"),
    inst(id="afmc-pune", name="Armed Forces Medical College", short="AFMC Pune",
         type="Government", city="Pune", state="Maharashtra", lat=18.5070, lon=73.8890,
         exam="NEET_UG", tier=1, est=1948, nirf=9, naac="A+",
         quota_scheme="AI", family="govt_med", pool="med"),
    inst(id="cmc-vellore", name="Christian Medical College Vellore", short="CMC Vellore",
         type="Private", city="Vellore", state="Tamil Nadu", lat=12.9240, lon=79.1350,
         exam="NEET_UG", tier=1, est=1900, nirf=3, naac="A++",
         quota_scheme="AI", family="govt_med", pool="med"),
    inst(id="ims-bhu", name="Institute of Medical Sciences, Banaras Hindu University", short="IMS BHU",
         type="Government", city="Varanasi", state="Uttar Pradesh", lat=25.2830, lon=82.9950,
         exam="NEET_UG", tier=2, est=1960, nirf=11, naac="A+",
         quota_scheme="AI", family="govt_med", pool="med"),
    inst(id="kgmu-lucknow", name="King George's Medical University", short="KGMU Lucknow",
         type="Government", city="Lucknow", state="Uttar Pradesh", lat=26.8700, lon=80.9120,
         exam="NEET_UG", tier=2, est=1911, nirf=16, naac="A+",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="gmc-mumbai", name="Grant Government Medical College", short="Grant MC Mumbai",
         type="Government", city="Mumbai", state="Maharashtra", lat=18.9630, lon=72.8340,
         exam="NEET_UG", tier=2, est=1845, nirf=30, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="mmc-chennai", name="Madras Medical College", short="Madras MC",
         type="Government", city="Chennai", state="Tamil Nadu", lat=13.0800, lon=80.2760,
         exam="NEET_UG", tier=2, est=1835, nirf=22, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="sms-jaipur", name="Sawai Man Singh Medical College", short="SMS Jaipur",
         type="Government", city="Jaipur", state="Rajasthan", lat=26.9040, lon=75.8140,
         exam="NEET_UG", tier=2, est=1947, nirf=34, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="omc-hyderabad", name="Osmania Medical College", short="Osmania MC",
         type="Government", city="Hyderabad", state="Telangana", lat=17.3800, lon=78.4780,
         exam="NEET_UG", tier=3, est=1846, nirf=48, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="gsvm-kanpur", name="Ganesh Shankar Vidyarthi Memorial Medical College", short="GSVM Kanpur",
         type="Government", city="Kanpur", state="Uttar Pradesh", lat=26.4600, lon=80.3300,
         exam="NEET_UG", tier=3, est=1955, nirf=72, naac="A",
         quota_scheme="STATE", family="govt_med", pool="med"),
    inst(id="kmc-manipal", name="Kasturba Medical College Manipal", short="KMC Manipal",
         type="Private", city="Manipal", state="Karnataka", lat=13.3520, lon=74.7930,
         exam="NEET_UG", tier=3, est=1953, nirf=18, naac="A++",
         quota_scheme="AI", family="private_med", pool="med"),
]


# --------------------------------------------------------------------------
# Generation helpers
# --------------------------------------------------------------------------

def band(rng: random.Random, lo: float, hi: float, nd: int = 0) -> float:
    v = rng.uniform(lo, hi)
    return round(v, nd) if nd else int(round(v))


def env_ratings(rng: random.Random, tier: int) -> dict:
    """Campus environment sub-ratings on a 1-5 scale, anchored to tier."""
    centre = {1: 4.45, 2: 4.10, 3: 3.75, 4: 3.40, 5: 3.05}[tier]

    def r(spread=0.45):
        # Capped just below 5.0 so ratings stay spread out; a saturated column
        # carries no information for the KNN distance.
        return round(min(4.9, max(2.2, rng.gauss(centre, spread))), 1)

    return {
        "infrastructure": r(),
        "hostel_mess": r(0.55),
        "faculty_student_ratio": r(0.5),
        "safety": r(0.4),
        "extracurricular": r(0.5),
        "student_rating": r(0.35),
    }


def placement_block(rng: random.Random, tier: int, pool: str) -> dict:
    (p_lo, p_hi), (m_lo, m_hi), (a_lo, a_hi), (h_lo, h_hi) = PLACEMENT_BAND[tier]
    median = round(rng.uniform(m_lo, m_hi), 1)
    avg = round(max(median, rng.uniform(a_lo, a_hi)), 1)
    if pool == "med":
        recruiters = rng.sample(MED_RECRUITER_POOL, 4)
        context = "Medical programmes: figures reflect starting roles / residency placement, not campus CTC."
    else:
        recruiters = rng.sample(RECRUITER_POOL[tier], 5)
        context = "Engineering programmes: campus placement figures."
    return {
        "placement_percent": band(rng, p_lo, p_hi),
        "median_package_lpa": median,
        "avg_package_lpa": avg,
        "highest_package_lpa": band(rng, h_lo, h_hi),
        "top_recruiters": recruiters,
        "metrics_context": context,
    }


def closing_ranks(rng: random.Random, college: dict, rank_factor: float) -> dict:
    """Closing ranks by year -> quota -> category."""
    base = BASE_RANK[college["exam"]][college["tier"]] * rank_factor
    base *= rng.uniform(0.85, 1.15)  # per-programme variation
    quotas = QUOTA_MULTIPLIER[college["quota_scheme"]]

    out = {}
    for i, year in enumerate(YEARS):
        # Older years close a little tighter in this synthetic model.
        year_scale = (1.0 - 0.055 * i) * rng.uniform(0.97, 1.03)
        out[str(year)] = {
            quota: {
                cat: min(EXAM_RANK_CEILING.get(college["exam"], 10**9),
                         max(1, int(round(base * qmul * cmul * year_scale))))
                for cat, cmul in CATEGORY_MULTIPLIER.items()
            }
            for quota, qmul in quotas.items()
        }
    return out


def build_programs(rng: random.Random, college: dict) -> list:
    pool = college["pool"]
    if pool == "med":
        chosen = [MED_BRANCHES[0]]
        if college["type"] != "Government" or rng.random() < 0.35:
            chosen.append(MED_BRANCHES[1])
        degree_of = {"MBBS": "MBBS", "BDS": "BDS"}
        duration_of = {"MBBS": 5.5, "BDS": 5.0}
    else:
        by_code = {b[1]: b for b in ENG_BRANCHES}
        codes = list(CORE_ENG)
        extras = EXTRA_ENG_BY_TIER[college["tier"]]
        codes += rng.sample(extras, min(N_EXTRA_BY_TIER[college["tier"]], len(extras)))
        chosen = [by_code[c] for c in codes]
        degree_of = {}
        duration_of = {}

    fee_lo, fee_hi = FEE_BAND[college["family"]]
    h_lo, h_hi = HOSTEL_FEE_BAND[college["family"]]
    college_fee_anchor = rng.uniform(fee_lo, fee_hi)
    hostel_fee = band(rng, h_lo, h_hi)

    programs = []
    for name, code, rank_factor, fee_factor in chosen:
        annual_fee = int(round(college_fee_anchor * fee_factor / 500.0) * 500)
        programs.append({
            "program_id": f"{college['id']}--{code.lower()}",
            "branch": name,
            "branch_code": code,
            "degree": degree_of.get(code, "B.Tech"),
            "duration_years": duration_of.get(code, 4),
            "seats": band(rng, 30, 180),
            "annual_fee_inr": annual_fee,
            "hostel_fee_inr": hostel_fee,
            "closing_ranks": closing_ranks(rng, college, rank_factor),
            "data_source": "synthetic-placeholder",
        })
    return programs


def min_marks_rule(college: dict) -> dict:
    """
    Class 12 aggregate requirement. Modelled on the real eligibility shape:
    JoSAA institutes ask for 75% (65% for SC/ST/PwD) or top-20-percentile;
    NEET asks 50% in PCB (40% for reserved categories).
    """
    if college["pool"] == "med":
        return {"general": 50, "reserved": 40, "subject_note": "Physics, Chemistry, Biology aggregate"}
    if college["family"] in ("iit", "nit", "iiit") or college["type"] == "Government":
        return {"general": 75, "reserved": 65, "subject_note": "Class 12 aggregate (or top-20 percentile of board)"}
    return {"general": 60, "reserved": 55, "subject_note": "Class 12 aggregate with Physics, Chemistry, Mathematics"}


def build_college(rng: random.Random, college: dict) -> dict:
    return {
        "college_id": college["id"],
        "name": college["name"],
        "short_name": college["short"],
        "type": college["type"],
        "city": college["city"],
        "state": college["state"],
        "location": {"lat": college["lat"], "lon": college["lon"], "geo_precision": "campus_approx"},
        "exam": college["exam"],
        "quota_scheme": college["quota_scheme"],
        "established": college["est"],
        "stream": "Medical" if college["pool"] == "med" else "Engineering",
        "accreditation": {
            "nirf_rank": college["nirf"],
            "naac_grade": college["naac"],
            "approvals": ["NMC"] if college["pool"] == "med" else ["AICTE", "UGC"],
        },
        "placement": placement_block(rng, college["tier"], college["pool"]),
        "environment": env_ratings(rng, college["tier"]),
        "hostel_available": college["hostel_available"],
        "women_only": college["women_only"],
        "female_supernumerary_seats": college["female_supernumerary"],
        "min_12_percent": min_marks_rule(college),
        "tier_hint": college["tier"],
        "programs": build_programs(rng, college),
        "data_source": "synthetic-placeholder",
    }


def build_counseling_events() -> list:
    """
    Illustrative counselling calendar used by the reminders feature.
    Dates are placeholders anchored to the current year - replace with the
    official JoSAA / MCC / state schedule each admission season.
    """
    year = date.today().year
    start = date(year, 6, 3)

    def d(offset_days: int) -> str:
        return (start + timedelta(days=offset_days)).isoformat()

    events = [
        ("josaa-registration", "JoSAA registration and choice filling opens", "JoSAA", "JEE_MAIN", 0),
        ("josaa-r1", "JoSAA Round 1 seat allotment", "JoSAA", "JEE_MAIN", 11),
        ("josaa-r2", "JoSAA Round 2 seat allotment", "JoSAA", "JEE_MAIN", 20),
        ("josaa-r3", "JoSAA Round 3 seat allotment", "JoSAA", "JEE_MAIN", 28),
        ("josaa-r4", "JoSAA Round 4 seat allotment", "JoSAA", "JEE_MAIN", 36),
        ("josaa-r5", "JoSAA Round 5 seat allotment", "JoSAA", "JEE_MAIN", 44),
        ("csab-special-1", "CSAB Special Round 1", "CSAB", "JEE_MAIN", 55),
        ("mcc-r1-registration", "MCC NEET UG Round 1 registration", "MCC", "NEET_UG", 40),
        ("mcc-r1-allotment", "MCC NEET UG Round 1 result", "MCC", "NEET_UG", 52),
        ("mcc-r2-allotment", "MCC NEET UG Round 2 result", "MCC", "NEET_UG", 74),
        ("mcc-mopup", "MCC NEET UG mop-up round", "MCC", "NEET_UG", 96),
        ("state-cet-r1", "State CET Round 1 allotment", "State CET", "STATE_CET", 46),
        ("state-cet-r2", "State CET Round 2 allotment", "State CET", "STATE_CET", 63),
    ]

    return [
        {
            "event_id": eid,
            "title": title,
            "authority": authority,
            "exam": exam,
            "date": d(offset),
            "is_placeholder": True,
            "note": "Illustrative date - confirm against the official schedule.",
        }
        for eid, title, authority, exam, offset in events
    ]


# --------------------------------------------------------------------------
# Private B.Tech admission on class 12 marks
# --------------------------------------------------------------------------
# Several private universities admit B.Tech either on a JEE Main rank or on
# class 12 marks in Physics and Mathematics, with JEE optional. Without this,
# every engineering programme in the corpus was rank-only, and a student with
# no rank who asked for private engineering got an empty list.
#
# VIT, SRM, Manipal and the other deemed universities run their own entrance
# tests, and the state-CET colleges admit on the CET, so they stay rank-only.
# The minimum marks below are placeholders like every other number here.
EXAM_OR_MERIT_COLLEGES = {
    "sharda-greater-noida": {"general": 60, "reserved": 55},
    "galgotias-greater-noida": {"general": 60, "reserved": 55},
    "amity-noida": {"general": 60, "reserved": 55},
    "bennett-greater-noida": {"general": 60, "reserved": 55},
}


def open_class_12_route(college: dict) -> None:
    minimum = EXAM_OR_MERIT_COLLEGES.get(college["college_id"])
    if not minimum:
        return
    college["min_12_percent"] = {
        **minimum,
        "subject_note": "Class 12 aggregate in Physics, Mathematics and one of "
                        "Chemistry, Biology or Computer Science",
    }
    for program in college["programs"]:
        # Closing ranks stay: a student who does have a JEE rank is still
        # judged on it, and gets the rank-based safety score.
        program["admission"] = {
            "channel": "EXAM_OR_MERIT",
            "exam": college.get("exam"),
            "quota_scheme": college.get("quota_scheme", "AI"),
            "min_12_percent": college["min_12_percent"],
        }


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Generate the FindYourCollege development dataset.")
    parser.add_argument("--seed", type=int, default=20260909, help="RNG seed (reproducible output)")
    parser.add_argument("--out", type=Path, default=HERE, help="output directory")
    parser.add_argument("--no-reviews", action="store_true",
                        help="skip the Kaggle student-review overlay (fully synthetic output)")
    args = parser.parse_args()

    rng = random.Random(args.seed)
    colleges = [build_college(rng, c) for c in INSTITUTIONS]
    # Applied after generation and without touching the RNG, so every other
    # record stays byte-identical.
    for college in colleges:
        open_class_12_route(college)
    # Merit- and direct-admission institutions: the courses a student who never
    # sat an entrance exam can actually apply to. Generated from their own RNG
    # stream so adding or removing one cannot shift the exam-based half.
    colleges += merit_admission.build_all(random.Random(args.seed + 1))
    n_programs = sum(len(c["programs"]) for c in colleges)
    by_channel = Counter(
        p.get("admission", {}).get("channel", "EXAM_RANK")
        for c in colleges for p in c["programs"]
    )

    payload = {
        "_meta": {
            "dataset": "FindYourCollege development seed",
            "generator_version": GENERATOR_VERSION,
            "seed": args.seed,
            "years": YEARS,
            "college_count": len(colleges),
            "program_count": n_programs,
            "programs_by_admission_channel": dict(sorted(by_channel.items())),
            "admission_channels": {
                "EXAM_RANK": "Seat allocated on an entrance-exam rank against a category- "
                             "and quota-wise closing rank (JoSAA/CSAB, MCC, state CET).",
                "EXAM_SCORE": "Seat allocated on an entrance-exam merit score against the "
                              "score that closed allocation (CUET-UG).",
                "MERIT_12": "Seat allocated from a class-12 merit list against a published "
                            "percentage cutoff per category.",
                "DIRECT": "Open admission above a minimum class-12 eligibility percentage; "
                          "no competitive cutoff.",
                "EXAM_OR_MERIT": "Either route admits; the student is placed by whichever "
                                 "serves them better.",
            },
            "data_disclaimer": (
                "Institution names, cities, states and approximate coordinates are real "
                "public information. All numeric values (closing ranks, fees, placement "
                "figures, environment ratings, NIRF ranks) are SYNTHETIC PLACEHOLDERS "
                "generated for development and demonstration only. Replace with official "
                "JoSAA / CSAB / MCC / state-CET and institute-published data before any "
                "real-world use."
            ),
            "official_sources": {
                "jee_seat_allocation": "JoSAA / CSAB published opening-closing ranks",
                "neet_ug": "Medical Counselling Committee (MCC)",
                "state_quota": "respective state CET authority",
                "class_12_merit_cutoffs": (
                    "the admitting authority's own merit list - DU CSAS, each state's "
                    "Directorate of Higher Education, or the university admission portal"
                ),
                "integrated_teacher_education": "NCET (NTA) and the university bulletin",
                "institute_universe": "AISHE (aishe.gov.in) and the UGC list of recognised universities",
                "private_intake": "AICTE approved-institutions list",
                "rankings": "NIRF",
                "accreditation": "NAAC / AICTE / UGC / NMC / NCTE",
            },
        },
        "colleges": colleges,
    }

    # Real student-review ratings and fees for the colleges that the reviewed
    # mapping matches to the Kaggle dataset (see kaggle_reviews.py). Applied
    # last, so the synthetic draw above is unchanged by it.
    if not args.no_reviews and kaggle_reviews.DEFAULT_CSV.exists():
        report = kaggle_reviews.apply(payload)
        if report["problems"]:
            raise SystemExit("kaggle overlay: " + "; ".join(report["problems"]))

    # Published fees checked against 2025-26 documents (see official_fees.py).
    # Applied after the review overlay so a checked figure always wins.
    if not args.no_reviews:
        fee_report = official_fees.apply(payload)
        if fee_report["problems"]:
            raise SystemExit("published fee overlay: " + "; ".join(fee_report["problems"]))

    out_dir: Path = args.out
    out_dir.mkdir(parents=True, exist_ok=True)

    colleges_path = out_dir / "colleges.sample.json"
    colleges_path.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    events_path = out_dir / "counseling_events.json"
    events_path.write_text(json.dumps(build_counseling_events(), indent=1, ensure_ascii=False) + "\n",
                           encoding="utf-8")

    print(f"wrote {colleges_path.name}: {len(colleges)} colleges, {n_programs} programmes")
    print(f"wrote {events_path.name}: {len(build_counseling_events())} counselling events")


if __name__ == "__main__":
    main()
