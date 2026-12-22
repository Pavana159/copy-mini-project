// =====================================
// 1. STORE FARMER GPS COORDINATES
// =====================================

let farmerLocation = null;

function setStatus(element, text, tone) {
    element.textContent = text;
    element.classList.remove("is-error", "is-info", "is-success", "is-warning");
    if (tone) {
        element.classList.add(`is-${tone}`);
    }
}

function populateExtractedFields(soilData) {
    if (!soilData) return;
    document.getElementById("extractedNitrogen").value = soilData.nitrogen ?? "";
    document.getElementById("extractedPhosphorus").value = soilData.phosphorus ?? "";
    document.getElementById("extractedPotassium").value = soilData.potassium ?? "";
    document.getElementById("extractedPH").value = soilData.ph ?? "";
}

function renderSuggestionItem(item) {
    const li = document.createElement("li");
    li.className = "suggestion-item";

    const head = document.createElement("div");
    head.className = "suggestion-head";

    const name = document.createElement("strong");
    name.textContent = item.crop;

    const score = document.createElement("span");
    score.className = "suggestion-score";
    score.textContent = `${item.score}%`;

    head.appendChild(name);
    head.appendChild(score);
    li.appendChild(head);

    const bar = document.createElement("div");
    bar.className = "score-bar";
    const fill = document.createElement("div");
    fill.className = "score-fill";
    const clampedScore = Math.max(0, Math.min(100, Number(item.score) || 0));
    fill.style.width = `${clampedScore}%`;
    bar.appendChild(fill);
    li.appendChild(bar);

    if (item.reasons && item.reasons.length) {
        const reasonText = document.createElement("p");
        reasonText.className = "suggestion-reason";
        reasonText.textContent = item.reasons.join(" ");
        li.appendChild(reasonText);
    }

    if (item.details) {
        const pills = document.createElement("div");
        pills.className = "fit-pills";
        const labels = [
            ["Weather", item.details.weather_fit],
            ["Soil", item.details.soil_fit],
            ["Texture", item.details.soil_type_fit],
            ["Water", item.details.water_fit],
            ["Rotation", item.details.rotation_fit],
        ];
        labels.forEach(([label, value]) => {
            if (value === undefined || value === null) return;
            const pill = document.createElement("span");
            pill.className = "fit-pill";
            pill.textContent = `${label}: ${value}%`;
            pills.appendChild(pill);
        });
        li.appendChild(pills);
    }

    return li;
}


// =====================================
// 2. DETECT FARMER LOCATION
// =====================================

document.getElementById("locationBtn").addEventListener("click", function () {
    const status = document.getElementById("locationStatus");

    if (!navigator.geolocation) {
        setStatus(status, "GPS is not supported by your browser.", "error");
        return;
    }

    setStatus(status, "Detecting location...", "info");

    navigator.geolocation.getCurrentPosition(
        function (position) {
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            farmerLocation = { latitude, longitude };

            document.getElementById("latitude").textContent = latitude.toFixed(5);
            document.getElementById("longitude").textContent = longitude.toFixed(5);
            setStatus(status, "Location detected successfully!", "success");
        },
        function (error) {
            console.error("GPS Error:", error);
            setStatus(
                status,
                "Unable to access location. Please allow GPS permission.",
                "error"
            );
        },
        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0,
        }
    );
});


// =====================================
// 3. SUBMIT FARMER INFORMATION
// =====================================

document.getElementById("farmerForm").addEventListener("submit", async function (event) {
    event.preventDefault();

    const message = document.getElementById("message");
    const result = document.getElementById("result");
    const submitBtn = document.getElementById("submitBtn");
    const recommendationSection = document.getElementById("recommendationSection");
    const recommendationStatus = document.getElementById("recommendationStatus");
    const recommendedCrop = document.getElementById("recommendedCrop");

    if (!farmerLocation) {
        setStatus(message, "Please detect your farm location first.", "error");
        return;
    }

    const previousCrops = [
        document.getElementById("previousCrop1").value.trim(),
        document.getElementById("previousCrop2").value.trim(),
        document.getElementById("previousCrop3").value.trim(),
        document.getElementById("previousCrop4").value.trim(),
        document.getElementById("previousCrop5").value.trim(),
    ].filter((crop) => crop !== "");

    const priorities = Array.from(
        document.querySelectorAll('input[name="priority"]:checked')
    ).map((item) => item.value);

    if (priorities.length === 0) {
        setStatus(message, "Please select at least one priority.", "error");
        return;
    }

    const selectedSoilMethod = document.querySelector(
        'input[name="soilMethod"]:checked'
    ).value;

    const soilData =
        selectedSoilMethod === "manual"
            ? {
                  nitrogen: document.getElementById("nitrogen").value,
                  phosphorus: document.getElementById("phosphorus").value,
                  potassium: document.getElementById("potassium").value,
                  ph: document.getElementById("soilPH").value,
              }
            : {
                  nitrogen: document.getElementById("extractedNitrogen").value,
                  phosphorus: document.getElementById("extractedPhosphorus").value,
                  potassium: document.getElementById("extractedPotassium").value,
                  ph: document.getElementById("extractedPH").value,
              };

    const farmerData = {
        latitude: farmerLocation.latitude,
        longitude: farmerLocation.longitude,
        land_area: document.getElementById("landArea").value,
        soil_type: document.getElementById("soilType").value,
        state: document.getElementById("stateName").value.trim(),
        district: document.getElementById("districtName").value.trim(),
        current_crop: document.getElementById("currentCrop").value.trim(),
        previous_crops: previousCrops,
        water_availability: document.getElementById("waterAvailability").value,
        season: document.getElementById("season").value,
        priorities: priorities,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = "Processing...";
    setStatus(message, "", null);
    result.textContent = "";
    recommendationSection.style.display = "none";
    recommendedCrop.textContent = "--";

    document.getElementById("rotationStatus").textContent =
        "Waiting for crop rotation analysis...";
    document.getElementById("rotationCurrentCrop").textContent = "--";
    document.getElementById("rotationPreviousCrops").textContent = "--";
    document.getElementById("rotationInsights").innerHTML = "";

    try {
        // STEP 1: Validate soil information
        setStatus(message, "Validating soil information...", "info");
        const soilResponse = await fetch("/api/soil-data", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ soil_data: soilData }),
        });
        const soilResult = await soilResponse.json();
        if (!soilResponse.ok) {
            const errors = soilResult.errors || [soilResult.message];
            throw new Error(errors.filter(Boolean).join("\n"));
        }

        // STEP 2: Submit farmer details & retrieve NASA POWER weather + region
        setStatus(message, "Retrieving NASA POWER weather data...", "info");
        const response = await fetch("/api/farmer-data", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(farmerData),
        });
        const data = await response.json();
        if (!response.ok) {
            const errors = data.errors || [data.message];
            throw new Error(errors.filter(Boolean).join("\n"));
        }
        if (!data.weather_data) {
            throw new Error("Weather information was not received from the server.");
        }

        // STEP 3: Rank India-aware crop suitability profiles
        setStatus(message, "Ranking suitable crops for your field...", "info");
        const cropResponse = await fetch("/api/recommend-crop", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                soil_data: soilResult.soil_data,
                weather_data: data.weather_data,
                farmer_data: {
                    ...data.farmer_data,
                    state: farmerData.state || (data.region ? data.region.state : null),
                    district: farmerData.district || (data.region ? data.region.district : null),
                },
            }),
        });
        const cropResult = await cropResponse.json();
        if (!cropResponse.ok) {
            const errors = cropResult.errors || [cropResult.message];
            throw new Error(
                errors.filter(Boolean).join("\n") || "Crop recommendation failed."
            );
        }
        if (!cropResult.recommended_crop) {
            throw new Error("Server did not return a recommended crop.");
        }

        // STEP 4: Show recommendation dashboard only after success
        recommendationSection.style.display = "block";
        recommendedCrop.textContent = cropResult.recommended_crop;

        const suggestionList = document.getElementById("cropSuggestions");
        suggestionList.innerHTML = "";
        (cropResult.suggestions || []).forEach((item) => {
            suggestionList.appendChild(renderSuggestionItem(item));
        });

        const modelWarning = document.getElementById("modelWarning");
        const allWarnings = [...(cropResult.warnings || [])];
        if (data.location_warning) {
            allWarnings.push(data.location_warning);
        }
        modelWarning.textContent = allWarnings.join(" ");
        modelWarning.classList.toggle("is-warning", allWarnings.length > 0);

        // Soil dashboard
        document.getElementById("dashNitrogen").textContent = soilResult.soil_data.nitrogen;
        document.getElementById("dashPhosphorus").textContent = soilResult.soil_data.phosphorus;
        document.getElementById("dashPotassium").textContent = soilResult.soil_data.potassium;
        document.getElementById("dashPH").textContent = soilResult.soil_data.ph;

        // Weather dashboard
        document.getElementById("dashTemperature").textContent =
            `${data.weather_data.average_temperature} °C`;
        document.getElementById("dashHumidity").textContent =
            `${data.weather_data.average_humidity} %`;
        document.getElementById("dashRainfall").textContent =
            `${data.weather_data.total_rainfall} mm`;
        document.getElementById("dashSolar").textContent =
            data.weather_data.average_solar_radiation !== undefined
                ? `${data.weather_data.average_solar_radiation} MJ/m²/day`
                : "--";
        document.getElementById("dashWind").textContent =
            data.weather_data.average_wind_speed !== undefined
                ? `${data.weather_data.average_wind_speed} m/s`
                : "--";
        document.getElementById("dashPeriod").textContent =
            data.weather_data.period_start && data.weather_data.period_end
                ? `${data.weather_data.period_start} to ${data.weather_data.period_end}`
                : "--";

        // Farm details dashboard
        const regionParts = [cropResult.district, cropResult.state].filter(Boolean);
        document.getElementById("dashRegion").textContent =
            regionParts.length ? regionParts.join(", ") : "India-wide (unspecified)";
        document.getElementById("dashLandArea").textContent =
            `${data.farmer_data.land_area} acres`;
        document.getElementById("dashSoilType").textContent = farmerData.soil_type;
        document.getElementById("dashWater").textContent = farmerData.water_availability;
        document.getElementById("dashSeason").textContent =
            cropResult.season_used || farmerData.season;

        // Explanation
        document.getElementById("aiExplanation").textContent =
            `FarmShift AI ranked ${cropResult.candidate_count} eligible crop profiles using ` +
            "NASA POWER recent weather, soil NPK and pH, soil type, water availability, " +
            "detected region, season, and current/previous crop history. Top match: " +
            `${cropResult.recommended_crop}. These are screening scores, not yield probabilities.`;

        recommendationStatus.textContent =
            cropResult.message || "Crop recommendation generated successfully!";

        // STEP 5: Crop rotation analysis
        setStatus(message, "Analyzing previous cropping history...", "info");
        try {
            const rotationResponse = await fetch("/api/crop-rotation", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    current_crop: farmerData.current_crop,
                    previous_crops: farmerData.previous_crops,
                }),
            });
            const rotationData = await rotationResponse.json();
            if (!rotationResponse.ok) {
                throw new Error(
                    rotationData.message || "Crop rotation analysis failed."
                );
            }

            const rotationResult = rotationData.rotation_result;
            document.getElementById("rotationCurrentCrop").textContent =
                rotationResult.current_crop_display || rotationResult.current_crop;
            document.getElementById("rotationPreviousCrops").textContent =
                rotationResult.previous_crops.length > 0
                    ? rotationResult.previous_crops.join(", ")
                    : "No previous crop information provided.";

            const rotationInsights = document.getElementById("rotationInsights");
            rotationInsights.innerHTML = "";
            rotationResult.rotation_analysis.forEach((insight) => {
                const li = document.createElement("li");
                li.textContent = insight;
                rotationInsights.appendChild(li);
            });

            document.getElementById("rotationStatus").textContent =
                "Crop rotation analysis completed successfully!";
        } catch (rotationError) {
            console.error("Crop Rotation Error:", rotationError);
            document.getElementById("rotationStatus").textContent =
                "Crop rotation analysis could not be completed.";
        }

        // STEP 6: Finalize UI & raw JSON preview
        setStatus(message, "FarmShift AI analysis completed successfully!", "success");
        result.textContent = JSON.stringify(
            {
                farmer_data: data.farmer_data,
                soil_data: soilResult.soil_data,
                weather_data: data.weather_data,
                crop_result: cropResult,
            },
            null,
            2
        );

        recommendationSection.scrollIntoView({
            behavior: "smooth",
            block: "start",
        });
    } catch (error) {
        setStatus(message, error.message, "error");
        console.error("FarmShift AI Error:", error);
        recommendationStatus.textContent = "Unable to generate crop recommendation.";
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Farmer Information";
    }
});


// =====================================
// 4. SOIL INFORMATION MODULE
// =====================================

const soilMethodOptions = document.querySelectorAll('input[name="soilMethod"]');
const manualSoilSection = document.getElementById("manualSoilSection");
const soilUploadSection = document.getElementById("soilUploadSection");

soilMethodOptions.forEach((option) => {
    option.addEventListener("change", function () {
        if (this.value === "manual") {
            manualSoilSection.style.display = "block";
            soilUploadSection.style.display = "none";
        } else {
            manualSoilSection.style.display = "none";
            soilUploadSection.style.display = "block";
        }
    });
});


// =====================================
// 5. SOIL HEALTH CARD IMAGE PREVIEW
// =====================================

const soilCardImage = document.getElementById("soilCardImage");
const soilImagePreview = document.getElementById("soilImagePreview");
const previewImage = document.getElementById("previewImage");
const ocrStatus = document.getElementById("ocrStatus");
let previewObjectURL = null;

soilCardImage.addEventListener("change", function () {
    const file = this.files[0];

    if (previewObjectURL) {
        URL.revokeObjectURL(previewObjectURL);
        previewObjectURL = null;
    }

    if (!file) {
        soilImagePreview.style.display = "none";
        return;
    }

    if (!file.type.startsWith("image/")) {
        setStatus(ocrStatus, "Please upload a valid PNG or JPG image.", "error");
        this.value = "";
        soilImagePreview.style.display = "none";
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        setStatus(ocrStatus, "Image size must be less than 5 MB.", "error");
        this.value = "";
        soilImagePreview.style.display = "none";
        return;
    }

    previewObjectURL = URL.createObjectURL(file);
    previewImage.src = previewObjectURL;
    soilImagePreview.style.display = "block";
    setStatus(ocrStatus, "", null);
});


// =====================================
// 6. SOIL HEALTH CARD OCR INTEGRATION
// =====================================

const extractSoilBtn = document.getElementById("extractSoilBtn");

extractSoilBtn.addEventListener("click", async function () {
    const file = soilCardImage.files[0];

    if (!file) {
        setStatus(ocrStatus, "Please upload a Soil Health Card first.", "error");
        return;
    }

    const formData = new FormData();
    formData.append("soil_image", file);

    extractSoilBtn.disabled = true;
    extractSoilBtn.textContent = "Extracting...";
    setStatus(ocrStatus, "Processing Soil Health Card...", "info");

    try {
        const response = await fetch("/api/soil-upload", {
            method: "POST",
            body: formData,
        });
        const data = await response.json();

        // Populate any partial values OCR managed to read even on 422.
        populateExtractedFields(data.soil_data);

        if (!response.ok) {
            throw new Error(
                data.message ||
                    (data.errors && data.errors.join("\n")) ||
                    "OCR extraction failed."
            );
        }

        setStatus(ocrStatus, data.message, "success");
    } catch (error) {
        setStatus(ocrStatus, error.message, "error");
        console.error("OCR Error:", error);
    } finally {
        extractSoilBtn.disabled = false;
        extractSoilBtn.textContent = "Extract Soil Details";
    }
});
