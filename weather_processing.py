"""Convert NASA POWER daily values into validated weather features."""
import math


def _valid_values(series):
    values = []
    for raw in series.values():
        try:
            value = float(raw)
            # NASA POWER uses -999 for missing data.
            if math.isfinite(value) and value > -900:
                values.append(value)
        except (TypeError, ValueError):
            continue
    if not values:
        raise ValueError("NASA returned no valid daily weather observations.")
    return values


def process_weather_data(weather_response):
    if not weather_response:
        return None
    try:
        parameters = weather_response.get("parameters", weather_response)
        temp = _valid_values(parameters["T2M"])
        humidity = _valid_values(parameters["RH2M"])
        rainfall = _valid_values(parameters["PRECTOTCORR"])
        solar = _valid_values(parameters["ALLSKY_SFC_SW_DWN"])
        wind = _valid_values(parameters["WS2M"])
        # Dataset rainfall is a crop-recommendation feature, not a daily rate.
        # A 30-day accumulation is used as a transparent recent-rainfall proxy.
        return {
            "average_temperature": round(sum(temp) / len(temp), 2),
            "average_humidity": round(sum(humidity) / len(humidity), 2),
            "total_rainfall": round(sum(rainfall), 2),
            "average_solar_radiation": round(sum(solar) / len(solar), 2),
            "average_wind_speed": round(sum(wind) / len(wind), 2),
            "rainfall_period_days": len(rainfall),
            "period_start": weather_response.get("period_start"),
            "period_end": weather_response.get("period_end"),
        }
    except (KeyError, TypeError, ValueError, ZeroDivisionError) as exc:
        print(f"Weather processing error: {exc}")
        return None


def validate_weather_data(weather_data):
    """Validate weather dict passed into /api/recommend-crop."""
    if not isinstance(weather_data, dict):
        return False, ["Weather information is required."]

    required = ("average_temperature", "average_humidity", "total_rainfall")
    errors = []
    cleaned = dict(weather_data)

    for field in required:
        if field not in weather_data or weather_data[field] in (None, ""):
            errors.append(f"{field} is required.")

    if errors:
        return False, errors

    try:
        temp = float(weather_data["average_temperature"])
        humidity = float(weather_data["average_humidity"])
        rainfall = float(weather_data["total_rainfall"])
    except (TypeError, ValueError):
        return False, ["Weather values must be valid numbers."]

    if not all(math.isfinite(v) for v in (temp, humidity, rainfall)):
        return False, ["Weather values must be finite numbers."]

    if not (-50 <= temp <= 65):
        errors.append("Average temperature is outside a valid range (-50 to 65 °C).")
    if not (0 <= humidity <= 100):
        errors.append("Average humidity must be between 0 and 100%.")
    if rainfall < 0:
        errors.append("Total rainfall cannot be negative.")

    if errors:
        return False, errors

    cleaned["average_temperature"] = temp
    cleaned["average_humidity"] = humidity
    cleaned["total_rainfall"] = rainfall
    return True, cleaned
