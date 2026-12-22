"""India-aware crop suitability ranking.

This is a transparent rule-based agronomic screening layer. It is not a yield
forecast and does not replace district/KVK recommendations. Thresholds are
broad screening ranges; local varieties, sowing windows and irrigation alter
the actual recommendation.

Crop profiles are loaded from ``data/india_crop_suitability_profiles.csv`` so
the documentation, data table, crop advisor, and rotation checker share one
single source of truth.
"""
import csv
from datetime import date
from pathlib import Path

PROFILES_CSV_PATH = (
    Path(__file__).resolve().parent / "data" / "india_crop_suitability_profiles.csv"
)


def _split_list(value):
    return [item.strip() for item in str(value or "").split(";") if item.strip()]


def load_crop_profiles(csv_path=PROFILES_CSV_PATH):
    """Load crop suitability profiles from CSV."""
    profiles = {}
    with open(csv_path, mode="r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            crop = row["crop"].strip().lower()
            if not crop:
                continue
            profiles[crop] = {
                "seasons": _split_list(row["seasons"]),
                "states": _split_list(row["states_common"]),
                "temp": (float(row["temperature_c_min"]), float(row["temperature_c_max"])),
                "humidity": (float(row["humidity_pct_min"]), float(row["humidity_pct_max"])),
                "rain": (
                    float(row["recent_30day_rainfall_mm_min"]),
                    float(row["recent_30day_rainfall_mm_max"]),
                ),
                "ph": (float(row["soil_ph_min"]), float(row["soil_ph_max"])),
                "soil": _split_list(row["soil_types"]),
                "water": int(row["water_level_required"]),
                "family": row["crop_family"].strip().lower(),
                "n": (float(row["n_min"]), float(row["n_max"])),
                "p": (float(row["p_min"]), float(row["p_max"])),
                "k": (float(row["k_min"]), float(row["k_max"])),
            }
    return profiles


CROPS = load_crop_profiles()
SUPPORTED_STATES = sorted({s for profile in CROPS.values() for s in profile["states"]})
SUPPORTED_SEASONS = ("Kharif", "Rabi", "Zaid", "Year-round")

LEGUME_FAMILIES = frozenset({"legume", "oilseed_legume"})

SOIL_ALIASES = {
    "red": "Red",
    "red soil": "Red",
    "black": "Black",
    "black soil": "Black",
    "alluvial": "Loamy",
    "alluvial soil": "Loamy",
    "laterite": "Silty",
    "laterite soil": "Silty",
}

STATE_ALIASES = {
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
    "nct of delhi": "Delhi",
    "national capital territory of delhi": "Delhi",
    "andaman & nicobar islands": "Andaman and Nicobar Islands",
    "jammu & kashmir": "Jammu and Kashmir",
    "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "daman & diu": "Dadra and Nagar Haveli and Daman and Diu",
}

_CANONICAL_STATE_MAP = {s.lower(): s for s in SUPPORTED_STATES}

CROP_ALIASES = {
    "paddy": "rice",
    "corn": "maize",
    "greengram": "mungbean",
    "moong": "mungbean",
    "moongbean": "mungbean",
    "mung": "mungbean",
    "blackgram": "blackgram",
    "urad": "blackgram",
    "arhar": "pigeonpea",
    "tur": "pigeonpea",
    "redgram": "pigeonpea",
    "pigeonpeas": "pigeonpea",
    "gram": "chickpea",
    "bengalgram": "chickpea",
    "chana": "chickpea",
    "ragi": "ragi",
    "fingermillet": "ragi",
    "jowar": "jowar",
    "sorghum": "jowar",
    "bajra": "bajra",
    "pearlmillet": "bajra",
    "groundnut": "groundnut",
    "peanut": "groundnut",
    "arecanut": "arecanut",
    "supari": "arecanut",
    "masoor": "lentil",
    "lentils": "lentil",
    "cowpea": "cowpea",
    "lobia": "cowpea",
    "fieldpea": "peas",
    "greenpea": "peas",
    "pea": "peas",
    "linseed": "linseed",
    "flax": "linseed",
    "castorseed": "castor",
    "safflower": "safflower",
    "chili": "chilli",
    "chillies": "chilli",
    "chilly": "chilli",
    "mirchi": "chilli",
    "sugercane": "sugarcane",
    "soya": "soybean",
    "soyabean": "soybean",
    "potatoes": "potato",
    "tomatoes": "tomato",
    "onions": "onion",
    "grape": "grapes",
}

WATER_LEVEL = {
    "Rainfed": 1,
    "Limited Irrigation": 2,
    "Moderate Irrigation": 2,
    "Good Irrigation": 3,
}


def season_for_month(month):
    if month in (6, 7, 8, 9):
        return "Kharif"
    if month in (10, 11, 12, 1, 2):
        return "Rabi"
    return "Zaid"


def normalize_crop_name(name):
    """Normalize common crop names and Indian aliases to canonical keys."""
    cleaned = str(name or "").strip().lower().replace(" ", "").replace("-", "").replace("_", "")
    return CROP_ALIASES.get(cleaned, cleaned)


def normalize_state_name(state):
    """Normalize a state name using common spelling/historical aliases."""
    raw = " ".join(str(state or "").strip().split())
    if not raw:
        return None
    stripped = raw.replace(" State", "").replace(" state", "").strip()
    lower = stripped.lower()
    if lower in STATE_ALIASES:
        return STATE_ALIASES[lower]
    if lower in _CANONICAL_STATE_MAP:
        return _CANONICAL_STATE_MAP[lower]
    return stripped.title()


def is_legume_family(family):
    return str(family or "").strip().lower() in LEGUME_FAMILIES


def _family(crop):
    return CROPS.get(crop, {}).get("family")


def _band_score(value, band):
    # Triangular score: best near the middle of the agronomic screening band,
    # gradually lower near its edges and outside it.
    lo, hi = band
    width = max(hi - lo, 1.0)
    midpoint = (lo + hi) / 2.0
    half_width = width / 2.0
    normalized_distance = abs(value - midpoint) / half_width
    if lo <= value <= hi:
        return max(0.0, 1.0 - 0.45 * normalized_distance)
    return max(0.0, 0.55 - (normalized_distance - 1.0) * 0.6)


# Keep backwards-compatible private alias used in any external references.
_norm_crop = normalize_crop_name


def recommend_indian_crops(soil, weather, farmer, state=None, district=None, top_n=5):
    month = date.today().month
    requested = farmer.get("season", "Not sure")
    auto_season = season_for_month(month)
    season = requested if requested in SUPPORTED_SEASONS else auto_season

    temp = float(weather["average_temperature"])
    humidity = float(weather["average_humidity"])
    rain = float(weather["total_rainfall"])
    n, p, k, ph = (float(soil[x]) for x in ("nitrogen", "phosphorus", "potassium", "ph"))

    raw_soil_type = str(farmer.get("soil_type") or "").strip()
    soil_type = SOIL_ALIASES.get(raw_soil_type.lower(), raw_soil_type)
    water = WATER_LEVEL.get(farmer.get("water_availability"), 1)

    previous = [normalize_crop_name(x) for x in farmer.get("previous_crops", []) if str(x).strip()]
    current = normalize_crop_name(farmer.get("current_crop"))
    history = previous + ([current] if current else [])
    priority = farmer.get("priorities", [])

    warnings = [
        "Suitability scores are transparent screening scores, not probabilities or yield predictions.",
        "NASA POWER values are recent historical daily observations, not a farm-level weather forecast.",
    ]

    state_norm = normalize_state_name(state)
    filter_state = state_norm
    if state_norm and state_norm not in _CANONICAL_STATE_MAP.values():
        warnings.append(
            f"State '{state_norm}' was not found in the regional crop profile table; "
            "showing broader India-wide candidates instead. Check the state spelling."
        )
        filter_state = None
    elif not state_norm:
        warnings.append(
            "State could not be identified from GPS. Add your state/district for tighter regional filtering."
        )

    if requested in ("Not sure", "", None):
        warnings.append(
            f"Season auto-detected from calendar month as {season}. Local sowing calendars can differ."
        )
    elif season != auto_season:
        warnings.append(
            f"You selected {season}; the broad national calendar month would normally indicate {auto_season}. "
            "Verify the local sowing window."
        )

    scored = []
    for crop, profile in CROPS.items():
        if season not in profile["seasons"]:
            continue
        if filter_state and filter_state not in profile["states"]:
            continue

        weather_score = (
            _band_score(temp, profile["temp"]) * 0.35
            + _band_score(humidity, profile["humidity"]) * 0.20
            + _band_score(rain, profile["rain"]) * 0.45
        )
        soil_score = (
            _band_score(ph, profile["ph"]) * 0.45
            + _band_score(n, profile["n"]) * 0.20
            + _band_score(p, profile["p"]) * 0.15
            + _band_score(k, profile["k"]) * 0.20
        )
        soil_type_score = (
            1.0
            if not soil_type or soil_type == "Don't know" or soil_type in profile["soil"]
            else 0.55
        )
        water_score = 1.0 if water >= profile["water"] else max(0.25, water / profile["water"])

        family = profile["family"]
        is_legume = is_legume_family(family)
        repeats = [h for h in history if h in CROPS and _family(h) == family]

        rotation_score = 1.0
        notes = []
        if current == crop:
            rotation_score -= 0.35
            notes.append("Same as current crop; changing crop may diversify the rotation.")
        if repeats:
            rotation_score -= min(0.45, 0.18 * len(repeats))
            notes.append("Recent crop history includes the same crop family.")
        if is_legume and "Improve Soil Health" in priority:
            rotation_score += 0.08
            notes.append("Legume option may support nitrogen fixation in a suitable rotation.")
        rotation_score = min(1.0, max(0.1, rotation_score))

        # Transparent weighted agronomic suitability; all components affect rank.
        total = (
            weather_score * 35
            + soil_score * 30
            + soil_type_score * 10
            + water_score * 10
            + rotation_score * 10
            + 5
        )
        # Small priority adjustments; do not let preferences overpower agronomy.
        if "Save Water" in priority and profile["water"] == 1:
            total += 1.0
        if "Improve Soil Health" in priority and is_legume:
            total += 1.0
        if "Reduce Farming Risks" in priority and profile["water"] == 1:
            total += 0.5
        total = max(0, min(100, total))

        scored.append({
            "crop": crop.replace("_", " ").title(),
            "score": round(total, 1),
            "family": family.replace("_", " "),
            "water_level": profile["water"],
            "reasons": notes or ["Matches the broad season, climate, soil and water screening profile."],
            "details": {
                "weather_fit": round(weather_score * 100, 1),
                "soil_fit": round(soil_score * 100, 1),
                "soil_type_fit": round(soil_type_score * 100, 1),
                "water_fit": round(water_score * 100, 1),
                "rotation_fit": round(rotation_score * 100, 1),
            },
        })

    scored.sort(key=lambda x: (x["score"], x["crop"]), reverse=True)

    if not scored:
        return {
            "success": False,
            "message": (
                "No crop passed the current state and season filters. "
                "Verify the detected state and season or choose a locally suitable season."
            ),
        }

    return {
        "success": True,
        "recommended_crop": scored[0]["crop"],
        "suggestions": scored[: max(1, min(top_n, len(scored)))],
        "season_used": season,
        "auto_season": auto_season,
        "state": state_norm or None,
        "state_filter_applied": bool(filter_state),
        "district": (district or "").strip() or None,
        "candidate_count": len(scored),
        "warnings": warnings,
        "message": (
            "Ranked using climate, soil nutrients and pH, soil type, water availability, "
            "state crop patterns, season, and all submitted crop history."
        ),
    }
