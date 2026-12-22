# ==========================================
# FARMSHIFT AI
# CROP ROTATION ANALYSIS MODULE
# ==========================================

from crop_advisor import CROPS, is_legume_family, normalize_crop_name

# Extra families for crops outside the 45-crop India screening table.
_EXTRA_CROP_FAMILIES = {
    "kidneybeans": "legume",
    "mothbeans": "legume",
    "millet": "millet",
    "apple": "fruit",
    "orange": "fruit",
}

# Build a single consistent family map from crop_advisor.CROPS + extras.
CROP_FAMILIES = {
    **_EXTRA_CROP_FAMILIES,
    **{crop: profile["family"] for crop, profile in CROPS.items()},
}


def analyze_crop_rotation(current_crop, previous_crops):
    raw_current = str(current_crop or "").strip()
    norm_current = normalize_crop_name(raw_current)

    normalized_previous = []
    display_previous = []
    for crop in previous_crops or []:
        text = str(crop or "").strip()
        if text:
            display_previous.append(text)
            normalized_previous.append(normalize_crop_name(text))

    analysis = []

    # Check repeated crops using canonical names (handles aliases like moong/mungbean).
    if norm_current and norm_current in normalized_previous:
        analysis.append(
            "The current crop has also been cultivated in previous seasons. "
            "Consider crop rotation to reduce continuous monocropping risks."
        )
    else:
        analysis.append(
            "The current crop is different from the recorded previous crops."
        )

    # Identify crop families.
    current_family = CROP_FAMILIES.get(norm_current)

    # Check same-family repetition across previous crops.
    same_family_previous = [
        disp
        for disp, norm in zip(display_previous, normalized_previous)
        if current_family and CROP_FAMILIES.get(norm) == current_family
    ]
    if same_family_previous and norm_current not in normalized_previous:
        analysis.append(
            f"Previous seasons included crops from the same ({current_family.replace('_', ' ')}) "
            f"family: {', '.join(dict.fromkeys(same_family_previous))}. "
            "Rotating to a different crop family can help break pest and nutrient cycles."
        )

    # Check previous legume cultivation (includes oilseed_legume such as groundnut).
    previous_legumes = [
        disp
        for disp, norm in zip(display_previous, normalized_previous)
        if is_legume_family(CROP_FAMILIES.get(norm))
    ]
    if previous_legumes:
        analysis.append(
            "Legume crops were present in the previous cropping history. "
            "Legumes can contribute to soil nitrogen through biological nitrogen fixation."
        )

    if current_family:
        analysis.append(
            f"The current crop belongs to the {current_family.replace('_', ' ')} crop family."
        )
    else:
        analysis.append(
            "Crop family information is not available for the selected crop."
        )

    return {
        "success": True,
        "current_crop": norm_current or raw_current.lower(),
        "current_crop_display": raw_current,
        "previous_crops": display_previous,
        "previous_crops_normalized": normalized_previous,
        "current_crop_family": current_family,
        "rotation_analysis": analysis,
    }
