"""Unit tests for India-aware crop advisor and crop rotation modules."""
import unittest

from crop_advisor import (
    CROPS,
    SUPPORTED_STATES,
    is_legume_family,
    normalize_crop_name,
    normalize_state_name,
    recommend_indian_crops,
)
from crop_rotation import CROP_FAMILIES, analyze_crop_rotation

SOIL = {"nitrogen": 90, "phosphorus": 42, "potassium": 43, "ph": 6.5}


class CropAdvisorTests(unittest.TestCase):
    def make_farmer(self, season, soil_type="Loamy", priorities=None):
        return {
            "season": season,
            "soil_type": soil_type,
            "water_availability": "Moderate Irrigation",
            "current_crop": "Rice",
            "previous_crops": ["Rice", "Maize", "Groundnut", "Ragi", "Cotton"],
            "priorities": priorities or ["Improve Soil Health", "Save Water"],
        }

    def test_profiles_loaded_from_csv(self):
        self.assertEqual(len(CROPS), 45)
        self.assertIn("Karnataka", SUPPORTED_STATES)
        for crop, profile in CROPS.items():
            self.assertIn("n", profile)
            self.assertIn("p", profile)
            self.assertIn("k", profile)
            self.assertEqual(CROP_FAMILIES[crop], profile["family"])

    def test_muskmelon_not_offered_in_rabi(self):
        weather = {"average_temperature": 22, "average_humidity": 65, "total_rainfall": 50}
        result = recommend_indian_crops(
            SOIL, weather, self.make_farmer("Rabi"), state="Karnataka", district="Shivamogga"
        )
        self.assertTrue(result["success"])
        self.assertNotIn("Muskmelon", [x["crop"] for x in result["suggestions"]])

    def test_muskmelon_not_offered_in_kharif(self):
        weather = {"average_temperature": 28, "average_humidity": 75, "total_rainfall": 180}
        result = recommend_indian_crops(
            SOIL, weather, self.make_farmer("Kharif"), state="Karnataka", district="Shivamogga"
        )
        self.assertTrue(result["success"])
        self.assertNotIn("Muskmelon", [x["crop"] for x in result["suggestions"]])

    def test_zaid_returns_multiple_options(self):
        weather = {"average_temperature": 34, "average_humidity": 40, "total_rainfall": 25}
        result = recommend_indian_crops(
            SOIL, weather, self.make_farmer("Zaid"), state="Karnataka", district="Shivamogga"
        )
        self.assertTrue(result["success"])
        self.assertGreaterEqual(len(result["suggestions"]), 3)

    def test_state_alias_and_unknown_state_fallback(self):
        self.assertEqual(normalize_state_name("Orissa"), "Odisha")
        self.assertEqual(normalize_state_name("nct of delhi"), "Delhi")

        weather = {"average_temperature": 26, "average_humidity": 70, "total_rainfall": 100}
        result = recommend_indian_crops(
            SOIL, weather, self.make_farmer("Kharif"), state="Atlantis"
        )
        self.assertTrue(result["success"])
        self.assertFalse(result["state_filter_applied"])
        self.assertTrue(any("not found" in w for w in result["warnings"]))

    def test_red_and_black_soil_types_supported(self):
        weather = {"average_temperature": 25, "average_humidity": 55, "total_rainfall": 70}
        res_black = recommend_indian_crops(
            SOIL, weather, self.make_farmer("Kharif", soil_type="Black"), state="Maharashtra", top_n=45
        )
        self.assertTrue(res_black["success"])
        cotton = next(x for x in res_black["suggestions"] if x["crop"] == "Cotton")
        self.assertEqual(cotton["details"]["soil_type_fit"], 100.0)

    def test_groundnut_receives_legume_soil_health_bonus(self):
        self.assertTrue(is_legume_family(CROPS["groundnut"]["family"]))
        weather = {"average_temperature": 27, "average_humidity": 55, "total_rainfall": 90}
        farmer = self.make_farmer("Kharif", priorities=["Improve Soil Health"])
        farmer["previous_crops"] = ["Rice"]
        result = recommend_indian_crops(SOIL, weather, farmer, state="Gujarat", top_n=45)
        groundnut = next(x for x in result["suggestions"] if x["crop"] == "Groundnut")
        self.assertTrue(any("nitrogen fixation" in r for r in groundnut["reasons"]))

    def test_crop_alias_and_rotation_consistency(self):
        self.assertEqual(normalize_crop_name("Pigeonpeas"), "pigeonpea")
        self.assertEqual(normalize_crop_name("moong"), "mungbean")
        self.assertEqual(normalize_crop_name("peanut"), "groundnut")

        rotation = analyze_crop_rotation("Moong", ["Mungbean", "Groundnut", "Pigeonpeas"])
        self.assertTrue(rotation["success"])
        self.assertEqual(rotation["current_crop"], "mungbean")
        self.assertEqual(rotation["current_crop_family"], "legume")
        self.assertTrue(any("previous seasons" in line for line in rotation["rotation_analysis"]))
        self.assertTrue(any("nitrogen fixation" in line for line in rotation["rotation_analysis"]))


if __name__ == "__main__":
    unittest.main()
