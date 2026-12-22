"""Flask API and validation tests for FarmShift AI."""
from io import BytesIO
import unittest
from unittest.mock import patch

from PIL import Image
from werkzeug.datastructures import FileStorage

import app as farmshift_app
from farmer_data import validate_farmer_data
from soil_upload import extract_soil_parameters, validate_soil_image
from weather_processing import validate_weather_data


def _png_bytes():
    buf = BytesIO()
    Image.new("RGB", (40, 40), color="white").save(buf, format="PNG")
    buf.seek(0)
    return buf


class FarmShiftAPITests(unittest.TestCase):
    def setUp(self):
        farmshift_app.app.config["TESTING"] = True
        self.client = farmshift_app.app.test_client()

    def _valid_farmer_payload(self):
        return {
            "latitude": 13.9299,
            "longitude": 75.5681,
            "land_area": 2.5,
            "soil_type": "Red",
            "state": "Karnataka",
            "district": "Shivamogga",
            "current_crop": "Rice",
            "previous_crops": ["Maize", "Groundnut"],
            "water_availability": "Moderate Irrigation",
            "season": "Kharif",
            "priorities": ["Improve Soil Health", "Save Water"],
        }

    def test_home_and_states_routes(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"FarmShift AI", res.data)
        self.assertIn(b'id="stateOptions"', res.data)

        states_res = self.client.get("/api/states")
        self.assertEqual(states_res.status_code, 200)
        payload = states_res.get_json()
        self.assertTrue(payload["success"])
        self.assertIn("Karnataka", payload["states"])

    def test_farmer_validation_accepts_new_soils_and_nested_location(self):
        for soil_type in ("Red", "Black", "Alluvial", "Laterite"):
            payload = self._valid_farmer_payload()
            payload["soil_type"] = soil_type
            cleaned, errors = validate_farmer_data(payload)
            self.assertEqual(errors, [])
            self.assertEqual(cleaned["soil_type"], soil_type)

            # Nested location dict (as returned by /api/farmer-data) must re-validate cleanly.
            cleaned2, errors2 = validate_farmer_data(cleaned)
            self.assertEqual(errors2, [])
            self.assertEqual(cleaned2["location"], cleaned["location"])

    def test_weather_validation_rejects_bad_values(self):
        ok, _ = validate_weather_data(
            {"average_temperature": 25, "average_humidity": 120, "total_rainfall": 10}
        )
        self.assertFalse(ok)
        ok, _ = validate_weather_data(
            {"average_temperature": "nan", "average_humidity": 60, "total_rainfall": 10}
        )
        self.assertFalse(ok)
        ok, _ = validate_weather_data(
            {"average_temperature": 25, "average_humidity": 60, "total_rainfall": -5}
        )
        self.assertFalse(ok)

    def test_soil_upload_validates_real_image_and_cleans_up(self):
        fake = FileStorage(stream=BytesIO(b"not an image"), filename="fake.jpg")
        ok, _ = validate_soil_image(fake)
        self.assertFalse(ok)

        with patch.object(
            farmshift_app,
            "extract_text_from_image",
            return_value=(True, "Nitrogen (N) 90\nPhosphorus (P) 42\nPotassium (K) 43\nSoil pH 6.5"),
        ):
            res = self.client.post(
                "/api/soil-upload",
                data={"soil_image": (_png_bytes(), "card.png")},
                content_type="multipart/form-data",
            )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["soil_data"]["nitrogen"], 90.0)
        self.assertEqual(data["soil_data"]["ph"], 6.5)
        temp_path = farmshift_app.os.path.join(farmshift_app.app.config["UPLOAD_FOLDER"], data["filename"])
        self.assertFalse(farmshift_app.os.path.exists(temp_path))

    def test_extract_soil_parameters_regex(self):
        text = "Nitrogen: 85\nPhosphorus (P) 40.5\nPotassium - 50\npH 6.8"
        params = extract_soil_parameters(text)
        self.assertEqual(params, {"nitrogen": 85.0, "phosphorus": 40.5, "potassium": 50.0, "ph": 6.8})

    def test_farmer_data_and_recommend_crop_flow(self):
        fake_nasa = {
            "period_start": "2026-11-15",
            "period_end": "2026-12-14",
            "parameters": {
                "T2M": {"20261201": 27.0, "20261202": 29.0},
                "RH2M": {"20261201": 70.0, "20261202": 74.0},
                "PRECTOTCORR": {"20261201": 4.0, "20261202": 6.0},
                "ALLSKY_SFC_SW_DWN": {"20261201": 18.2, "20261202": 19.0},
                "WS2M": {"20261201": 2.1, "20261202": 2.5},
            },
        }
        with patch.object(farmshift_app, "get_nasa_data", return_value=fake_nasa):
            res = self.client.post("/api/farmer-data", json=self._valid_farmer_payload())
        self.assertEqual(res.status_code, 200)
        farmer_resp = res.get_json()
        self.assertTrue(farmer_resp["success"])
        self.assertEqual(farmer_resp["weather_data"]["average_temperature"], 28.0)

        # Invalid weather must be rejected with 400
        bad_res = self.client.post(
            "/api/recommend-crop",
            json={
                "soil_data": {"nitrogen": 90, "phosphorus": 42, "potassium": 43, "ph": 6.5},
                "weather_data": {"average_temperature": 28, "average_humidity": 150, "total_rainfall": 10},
                "farmer_data": farmer_resp["farmer_data"],
            },
        )
        self.assertEqual(bad_res.status_code, 400)

        # Valid recommend request succeeds
        rec_res = self.client.post(
            "/api/recommend-crop",
            json={
                "soil_data": {"nitrogen": 90, "phosphorus": 42, "potassium": 43, "ph": 6.5},
                "weather_data": farmer_resp["weather_data"],
                "farmer_data": farmer_resp["farmer_data"],
            },
        )
        self.assertEqual(rec_res.status_code, 200)
        rec = rec_res.get_json()
        self.assertTrue(rec["success"])
        self.assertTrue(rec["suggestions"])

    def test_crop_rotation_endpoint(self):
        res = self.client.post(
            "/api/crop-rotation",
            json={"current_crop": "Arhar", "previous_crops": ["Pigeonpea", "Rice"]},
        )
        self.assertEqual(res.status_code, 200)
        rot = res.get_json()["rotation_result"]
        self.assertEqual(rot["current_crop"], "pigeonpea")
        self.assertEqual(rot["current_crop_family"], "legume")


if __name__ == "__main__":
    unittest.main()
