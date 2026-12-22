# FarmShift AI — India-aware crop recommendation

## What this version does

1. Reads GPS coordinates from the browser.
2. Retrieves a completed 30-day historical weather window from NASA POWER.
3. Tries to identify the Indian state and district using OpenStreetMap reverse geocoding. You can enter state/district manually if the lookup fails.
4. Accepts soil N, P, K, pH manually or attempts to read a Soil Health Card image with Tesseract OCR.
5. Uses the current month to auto-select a broad national season when the farmer chooses **Auto detect from date**.
6. Ranks 45 Indian crop profiles using climate, soil nutrients, soil pH, soil type, water availability, state-level common-crop coverage, season, current crop, up to five previous crops, and farmer priorities.
7. Returns up to five crop options with a transparent suitability score and component scores.

## Important: what the scores mean

The suitability score is a transparent screening score, **not** a probability, yield estimate, guarantee, or official crop advisory. The crop profiles use broad agronomic ranges and common-state lists. They are intended for a student prototype and need validation against district-level agricultural university/KVK recommendations before real farm decisions.

The previous `Crop_recommendation.csv` and Random Forest model are retained under `ml/` as a legacy experiment. That dataset has only 2,200 rows, 22 crop labels, and seven numeric features. It does not contain state, district, season, soil texture, water availability, or crop history. Its rainfall feature also does not document a period matching NASA's recent 30-day rainfall total. For these reasons, the live recommendation path does not let that generic model dominate the regional ranking. The live system instead uses the explicit India-aware crop profile and scoring engine in `crop_advisor.py`.

## Avoiding the repeated Muskmelon result

Muskmelon is only eligible in the Zaid season in this profile and only in the listed common states. It must also match temperature, humidity, recent rainfall, soil pH/texture, and water conditions. It is not a default result and is filtered out in Rabi/Kharif. The same logic applies to all crops.

## Files

- `app.py` — Flask routes and integration.
- `crop_advisor.py` — India-aware crop eligibility and ranking (loads profiles from CSV).
- `data/india_crop_suitability_profiles.csv` — single source of truth for the 45 broad crop profiles (including NPK bands) used by the advisor and rotation checker.
- `nasa_api.py`, `weather_processing.py` — NASA POWER request, aggregation, and validation.
- `soil_info.py`, `soil_upload.py` — soil validation, real image format checks, temp cleanup, and OCR.
- `farmer_data.py` — farmer input validation (including Red, Black, Alluvial, and Laterite soils).
- `crop_rotation.py` — crop family and rotation observations sharing canonical names/families with `crop_advisor.py`.
- `test_crop_advisor.py`, `test_app.py` — automated `unittest` suite for scoring, rotation, validation, and Flask API endpoints.
- `templates/`, `static/` — user interface.
- `ml/` — retained generic ML experiment; not the live recommendation engine (optional dependencies in `requirements-ml.txt`).

## Setup on Windows

1. Extract this ZIP.
2. Open the `FarmShift_AI_Production` folder in VS Code.
3. Open Terminal in that folder.
4. Create and activate a virtual environment:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\activate
   ```

5. Install runtime packages (add `-r requirements-ml.txt` only if running legacy `ml/` scripts):

   ```powershell
   python -m pip install --upgrade pip
   pip install -r requirements.txt
   ```

6. Run automated tests (optional):

   ```powershell
   python -m unittest test_crop_advisor test_app -v
   ```

   (`test_nasa.py`, `test_weather.py`, and `test_ocr.py` are standalone manual scripts that call live APIs or local Tesseract.)

7. Start the app:

   ```powershell
   python app.py
   ```

8. Open `http://127.0.0.1:5000`.

Browser GPS normally requires localhost (`127.0.0.1`) or HTTPS. Allow location permission. Set `$env:HOST = "0.0.0.0"` only if you intentionally want to bind on all interfaces.

## Soil Health Card OCR

OCR requires the Tesseract application in addition to the Python package. Install Tesseract for Windows. If it is not detected automatically, set its path before running:

```powershell
$env:TESSERACT_CMD = "C:\Program Files\Tesseract-OCR\tesseract.exe"
python app.py
```

Always verify OCR-extracted N, P, K and pH values before submitting.

## Data and scientific limitations

- NASA POWER daily values are historical gridded environmental estimates, not a farm sensor and not a weather forecast. The app aggregates a recent 30-day period. The rainfall total is a recent-weather indicator, not seasonal rainfall.
- A 30-day weather window alone cannot establish monsoon onset, soil moisture at root depth, irrigation reliability, pest pressure, variety duration, market price, or sowing feasibility.
- State common-crop lists are broad. A state can contain multiple agro-climatic zones and a crop may be suitable in one district but unsuitable in another.
- The crop profile ranges are screening approximations, not a substitute for local crop calendars, variety recommendations, soil tests, and extension advice.
- If state detection fails, enter the state and district in the form. If neither is known, the advisor uses a broader India-wide candidate pool.
- The current month season mapping is a broad national approximation: Kharif (June–September), Rabi (October–February), Zaid (March–May). Local calendars can differ, and the user can override the season.

## Recommended next step for a research-grade model

Download official district/season/crop/year area-production-yield records from the Government of India's DES/OGD portals, merge them with climate windows and soil/agro-climatic zone data, and train/evaluate a model using location-aware and season-aware features. Keep districts/years separated during validation to avoid data leakage. Do not create synthetic rows and present them as real observations.

## Official references

- NASA POWER API: https://power.larc.nasa.gov/docs/
- Government of India DES Agricultural Statistics: https://desagri.gov.in/divisions-cell/agricultural-statistics-division/
- DES Area, Production & Yield query: https://data.desagri.gov.in/website/apy-query-report-web
- OGD India district-wise season-wise crop production catalogue: https://data.gov.in/catalog/district-wise-season-wise-crop-production-statistics-0
- IMD agrometeorological guidance on district/block cropping patterns and sowing dates: https://mausam.imd.gov.in/imd_latest/contents/pdf/gkms_sop.pdf
- ICAR India agricultural calendar overview: https://www.icar.gov.in/sites/default/files/Circulars/India_BRICS_Agriculture_Report.pdf
