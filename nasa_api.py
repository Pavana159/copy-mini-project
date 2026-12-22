"""NASA POWER daily weather retrieval for FarmShift AI."""
from datetime import date, timedelta
import requests

NASA_API_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"

def get_nasa_data(latitude, longitude):
    # POWER daily data can have a reporting delay. Use a completed 30-day window
    # ending 7 days before today rather than hard-coded dates.
    end_date = date.today() - timedelta(days=7)
    start_date = end_date - timedelta(days=29)
    params = {
        "parameters": "T2M,RH2M,PRECTOTCORR,ALLSKY_SFC_SW_DWN,WS2M",
        "community": "AG",
        "latitude": float(latitude),
        "longitude": float(longitude),
        "start": start_date.strftime("%Y%m%d"),
        "end": end_date.strftime("%Y%m%d"),
        "format": "JSON"
    }
    try:
        response = requests.get(NASA_API_URL, params=params, timeout=(5, 30))
        response.raise_for_status()
        payload = response.json()
        return {
            "parameters": payload["properties"]["parameter"],
            "period_start": start_date.isoformat(),
            "period_end": end_date.isoformat()
        }
    except (requests.RequestException, KeyError, ValueError, TypeError) as exc:
        print(f"NASA POWER request failed: {exc}")
        return None
