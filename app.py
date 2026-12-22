import os
import requests
from flask import Flask, render_template, request, jsonify
import pytesseract

from farmer_data import validate_farmer_data
from nasa_api import get_nasa_data
from weather_processing import process_weather_data, validate_weather_data
from soil_info import validate_soil_data
from soil_upload import validate_soil_image, extract_text_from_image, extract_soil_parameters
from crop_rotation import analyze_crop_rotation
from crop_advisor import SUPPORTED_STATES, recommend_indian_crops

app = Flask(__name__)
app.config["UPLOAD_FOLDER"] = os.path.join(app.root_path, "uploads")
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

tesseract_cmd = os.environ.get("TESSERACT_CMD")
if tesseract_cmd:
    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd


def reverse_geocode_india(lat, lon):
    """Best-effort OpenStreetMap reverse geocoding; app still works if offline."""
    try:
        response = requests.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 8},
            headers={"User-Agent": "FarmShiftAI/1.0 educational crop advisory"},
            timeout=8,
        )
        response.raise_for_status()
        address = response.json().get("address", {})
        country = address.get("country", "")
        state = address.get("state") or address.get("state_district")
        district = (
            address.get("county")
            or address.get("state_district")
            or address.get("district")
            or address.get("city_district")
        )
        if country and country.lower() not in ("india", "भारत"):
            return None, None, "GPS location appears to be outside India."
        return state, district, None
    except requests.RequestException as exc:
        app.logger.warning("Reverse geocoding failed for (%s, %s): %s", lat, lon, exc)
        return None, None, "Could not reverse-geocode GPS. Regional crop filtering will be broader."
    except (ValueError, TypeError, KeyError) as exc:
        app.logger.warning("Unexpected reverse geocoding payload: %s", exc)
        return None, None, "Could not reverse-geocode GPS. Regional crop filtering will be broader."


@app.route("/")
def home():
    return render_template("index.html", states=SUPPORTED_STATES)


@app.route("/api/states", methods=["GET"])
def list_states():
    return jsonify(success=True, states=SUPPORTED_STATES)


@app.route("/api/soil-data", methods=["POST"])
def submit_soil_data():
    data = request.get_json(silent=True) or {}
    soil = data.get("soil_data")
    if not isinstance(soil, dict):
        return jsonify(success=False, errors=["Soil information is required."]), 400
    ok, result = validate_soil_data(soil)
    if not ok:
        return jsonify(success=False, errors=result), 400
    return jsonify(success=True, soil_data=result)


@app.route("/api/farmer-data", methods=["POST"])
def submit_farmer_data():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify(success=False, message="Invalid farmer information."), 400
    farmer, errors = validate_farmer_data(data)
    if errors:
        return jsonify(success=False, errors=errors), 400

    lat = farmer["location"]["latitude"]
    lon = farmer["location"]["longitude"]
    weather_response = get_nasa_data(lat, lon)
    if not weather_response:
        return jsonify(
            success=False,
            message="NASA POWER data could not be retrieved. Check internet connection and try again.",
        ), 502

    weather = process_weather_data(weather_response)
    if not weather:
        return jsonify(
            success=False,
            message="NASA weather data could not be processed.",
        ), 502

    manual_state = farmer.get("state")
    manual_district = farmer.get("district")
    geo_state, geo_district, geo_warning = None, None, None
    if not manual_state or not manual_district:
        geo_state, geo_district, geo_warning = reverse_geocode_india(lat, lon)
        if manual_state:
            # User explicitly supplied state; avoid confusing fallback warnings.
            geo_warning = None

    resolved_state = manual_state or geo_state or None
    resolved_district = manual_district or geo_district or None
    farmer["state"] = resolved_state
    farmer["district"] = resolved_district

    return jsonify(
        success=True,
        message="NASA POWER historical weather data retrieved.",
        farmer_data=farmer,
        weather_data=weather,
        region={"state": resolved_state, "district": resolved_district},
        location_warning=geo_warning,
    )


@app.route("/api/soil-upload", methods=["POST"])
def upload_soil_card():
    file = request.files.get("soil_image")
    ok, result = validate_soil_image(file)
    if not ok:
        return jsonify(success=False, message=result), 400

    safe_name = os.path.basename(result)
    path = os.path.join(app.config["UPLOAD_FOLDER"], safe_name)
    try:
        file.save(path)
        ok, extracted = extract_text_from_image(path)
        if not ok:
            return jsonify(success=False, message=extracted), 422

        soil = extract_soil_parameters(extracted)
        missing = [key for key, value in soil.items() if value is None]
        if missing:
            return jsonify(
                success=False,
                message="OCR could not read: " + ", ".join(missing) + ". Please enter those values manually.",
                soil_data=soil,
            ), 422

        valid, cleaned = validate_soil_data(soil)
        if not valid:
            return jsonify(
                success=False,
                message="OCR values need checking.",
                errors=cleaned,
                soil_data=soil,
            ), 422

        return jsonify(
            success=True,
            message="Soil card scanned. Please verify the extracted values.",
            filename=safe_name,
            soil_data=cleaned,
        )
    finally:
        if os.path.exists(path):
            try:
                os.remove(path)
            except OSError as exc:
                app.logger.warning("Could not remove temporary upload %s: %s", path, exc)


@app.route("/api/recommend-crop", methods=["POST"])
def recommend_crop():
    data = request.get_json(silent=True) or {}
    soil = data.get("soil_data")
    weather = data.get("weather_data")
    farmer = data.get("farmer_data")
    if not all(isinstance(x, dict) for x in (soil, weather, farmer)):
        return jsonify(
            success=False,
            message="Soil, weather and farmer information are required.",
        ), 400

    valid_soil, cleaned_soil = validate_soil_data(soil)
    if not valid_soil:
        return jsonify(success=False, errors=cleaned_soil), 400

    valid_weather, cleaned_weather = validate_weather_data(weather)
    if not valid_weather:
        return jsonify(success=False, errors=cleaned_weather), 400

    cleaned_farmer, farmer_errors = validate_farmer_data(farmer)
    if farmer_errors:
        return jsonify(success=False, errors=farmer_errors), 400

    try:
        result = recommend_indian_crops(
            cleaned_soil,
            cleaned_weather,
            cleaned_farmer,
            state=cleaned_farmer.get("state"),
            district=cleaned_farmer.get("district"),
            top_n=5,
        )
    except (KeyError, TypeError, ValueError) as exc:
        app.logger.exception("Crop ranking failed")
        return jsonify(success=False, message=f"Could not rank crops: {exc}"), 400

    if not result.get("success"):
        return jsonify(result), 422
    return jsonify(result)


@app.route("/api/crop-rotation", methods=["POST"])
def crop_rotation():
    data = request.get_json(silent=True) or {}
    current = data.get("current_crop")
    previous = data.get("previous_crops", [])
    if not isinstance(current, str) or not current.strip() or not isinstance(previous, list):
        return jsonify(
            success=False,
            message="Current crop and previous crop list are required.",
        ), 400
    return jsonify(success=True, rotation_result=analyze_crop_rotation(current, previous))


@app.errorhandler(413)
def too_large(_):
    return jsonify(success=False, message="Upload is too large. Maximum size is 5 MB."), 413


if __name__ == "__main__":
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("DEBUG", "0") == "1",
    )
