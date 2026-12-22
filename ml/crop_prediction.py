"""Production crop ranking using the trained Random Forest model."""
import math
from pathlib import Path
import joblib
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "crop_model.pkl"
FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]

# Training-data ranges are used only to flag extrapolation, never to silently
# clamp farmer values.
DATA_RANGES = {
    "N": (0, 140), "P": (5, 145), "K": (5, 205),
    "temperature": (8.83, 43.68), "humidity": (14.26, 99.98),
    "ph": (3.50, 9.94), "rainfall": (20.21, 298.56)
}

def _load_model():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model file not found: {MODEL_PATH}. Run: python ml/train_model.py"
        )
    return joblib.load(MODEL_PATH)

model = _load_model()

def predict_crop(soil_data, weather_data, top_n=5):
    try:
        values = {
            "N": float(soil_data["nitrogen"]),
            "P": float(soil_data["phosphorus"]),
            "K": float(soil_data["potassium"]),
            "temperature": float(weather_data["average_temperature"]),
            "humidity": float(weather_data["average_humidity"]),
            "ph": float(soil_data["ph"]),
            "rainfall": float(weather_data["total_rainfall"])
        }
        if not all(math.isfinite(v) for v in values.values()):
            raise ValueError("All model input values must be finite numbers.")

        input_frame = pd.DataFrame([[values[f] for f in FEATURES]], columns=FEATURES)
        probabilities = model.predict_proba(input_frame)[0]
        ranked = sorted(
            zip(model.classes_, probabilities),
            key=lambda item: item[1],
            reverse=True
        )[:max(1, min(int(top_n), len(model.classes_)))]

        suggestions = [
            {"crop": str(crop), "score": round(float(score) * 100, 1)}
            for crop, score in ranked
        ]
        out_of_range = []
        for feature, value in values.items():
            low, high = DATA_RANGES[feature]
            if value < low or value > high:
                out_of_range.append({
                    "feature": feature,
                    "value": round(value, 2),
                    "training_min": low,
                    "training_max": high
                })

        return {
            "success": True,
            "recommended_crop": suggestions[0]["crop"],
            "suggestions": suggestions,
            "input_values": values,
            "out_of_training_range": out_of_range,
            "warning": (
                "One or more values are outside the training dataset range. "
                "Treat the ranking as a preliminary model result and verify "
                "with local agricultural guidance."
            ) if out_of_range else None
        }
    except (KeyError, TypeError, ValueError, OSError) as exc:
        print(f"Crop prediction error: {exc}")
        return {"success": False, "message": str(exc)}
