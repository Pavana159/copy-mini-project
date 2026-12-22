// =====================================
// FARMSHIFT AI — FRONTEND CONTROLLER
// Preserves 100% of existing API integration & syncs live data to 3D scenes
// =====================================

let farmerLocation = null;
let cropFillTarget = "current";

function setStatus(element, text, tone) {
    if (!element) return;
    element.textContent = text;
    element.classList.remove("is-error", "is-info", "is-success", "is-warning");
    if (tone) {
        element.classList.add(`is-${tone}`);
    }
}

function getActiveSoilValues() {
    const selectedMethod = document.querySelector('input[name="soilMethod"]:checked')?.value || "manual";
    if (selectedMethod === "manual") {
        return {
            n: document.getElementById("nitrogen").value.trim(),
            p: document.getElementById("phosphorus").value.trim(),
            k: document.getElementById("potassium").value.trim(),
            ph: document.getElementById("soilPH").value.trim(),
        };
    }
    return {
        n: document.getElementById("extractedNitrogen").value.trim(),
        p: document.getElementById("extractedPhosphorus").value.trim(),
        k: document.getElementById("extractedPotassium").value.trim(),
        ph: document.getElementById("extractedPH").value.trim(),
    };
}

function syncLiveHud() {
    const soil = getActiveSoilValues();
    const soilType = document.getElementById("soilType").value || "";
    const water = document.getElementById("waterAvailability").value || "";
    const seasonSel = document.getElementById("season");
    const seasonText = seasonSel.value === "Not sure" ? "Auto detect" : seasonSel.value;
    const currentCrop = document.getElementById("currentCrop").value.trim();

    // Hero floating soil HUD
    document.getElementById("heroPh").textContent = soil.ph ? `Soil pH: ${soil.ph}` : "Soil pH: --";
    document.getElementById("heroNpk").textContent = `NPK: ${soil.n || "--"} / ${soil.p || "--"} / ${soil.k || "--"}`;

    // 3D Farmland HUD
    document.getElementById("twinPh").textContent = soil.ph || "--";
    document.getElementById("twinN").textContent = soil.n || "--";
    document.getElementById("twinP").textContent = soil.p || "--";
    document.getElementById("twinK").textContent = soil.k || "--";
    document.getElementById("twinSoilType").textContent = soilType || "--";
    document.getElementById("twinWater").textContent = water || "--";
    document.getElementById("twinSeason").textContent = seasonText || "--";
    document.getElementById("twinCrop").textContent = currentCrop || "--";

    // 3D Isometric Soil Strata Badges & Dynamic Topsoil Tint
    document.getElementById("soilVizN").textContent = soil.n || "--";
    document.getElementById("soilVizP").textContent = soil.p || "--";
    document.getElementById("soilVizK").textContent = soil.k || "--";
    document.getElementById("soilVizPh").textContent = soil.ph || "--";

    const soilLayerTop = document.getElementById("soilLayerTop");
    const soilVizLabel = document.getElementById("soilVizLabel");
    const phNum = Number(soil.ph);
    if (soil.ph && Number.isFinite(phNum)) {
        if (phNum < 5.8) {
            soilLayerTop.style.background = "linear-gradient(180deg, #7c2d12, #9a3412)";
            soilVizLabel.textContent = `Acidic soil profile (pH ${phNum})`;
        } else if (phNum > 7.8) {
            soilLayerTop.style.background = "linear-gradient(180deg, #4b5563, #374151)";
            soilVizLabel.textContent = `Alkaline soil profile (pH ${phNum})`;
        } else {
            soilLayerTop.style.background = "linear-gradient(180deg, #3f2814, #14532d)";
            soilVizLabel.textContent = `Balanced soil pH zone (${phNum})`;
        }
    } else if (soil.n || soil.p || soil.k) {
        soilVizLabel.textContent = "Add Soil pH to highlight acidity zone";
    } else {
        soilLayerTop.style.background = "linear-gradient(180deg, #3f2814, #5c3a1e)";
        soilVizLabel.textContent = "Enter NPK & pH to preview nutrient balance";
    }

    // Readiness progress
    const gpsOk = Boolean(farmerLocation);
    const soilOk = Boolean(soil.n && soil.p && soil.k && soil.ph);
    const priorityOk = document.querySelectorAll('input[name="priority"]:checked').length > 0;
    const pct = Math.round(([gpsOk, soilOk, priorityOk].filter(Boolean).length / 3) * 100);
    document.getElementById("readinessPercent").textContent = `${pct}%`;
    document.getElementById("readinessBar").style.width = `${pct}%`;

    // Sync into 3D scene if loaded
    if (window.FarmShift3D && typeof window.FarmShift3D.updateSoil === "function") {
        window.FarmShift3D.updateSoil({
            n: soil.n ? Number(soil.n) : null,
            p: soil.p ? Number(soil.p) : null,
            k: soil.k ? Number(soil.k) : null,
            ph: soil.ph ? Number(soil.ph) : null,
            type: soilType || null,
        });
    }
}

function populateExtractedFields(soilData) {
    if (!soilData) return;
    document.getElementById("extractedNitrogen").value = soilData.nitrogen ?? "";
    document.getElementById("extractedPhosphorus").value = soilData.phosphorus ?? "";
    document.getElementById("extractedPotassium").value = soilData.potassium ?? "";
    document.getElementById("extractedPH").value = soilData.ph ?? "";
    syncLiveHud();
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

function renderTopBreakdown(details) {
    const container = document.getElementById("topBreakdownBars");
    if (!container) return;
    container.innerHTML = "";
    if (!details) return;

    const rows = [
        ["Weather Fit (35%)", details.weather_fit, "is-sky"],
        ["Soil NPK & pH (30%)", details.soil_fit, ""],
        ["Soil Texture (10%)", details.soil_type_fit, "is-amber"],
        ["Water Access (10%)", details.water_fit, "is-lime"],
        ["Rotation Fit (10%)", details.rotation_fit, "is-violet"],
    ];

    rows.forEach(([label, value, colorClass]) => {
        if (value === undefined || value === null) return;
        const pct = Math.max(0, Math.min(100, Number(value) || 0));

        const row = document.createElement("div");
        row.className = "breakdown-row";

        const head = document.createElement("div");
        head.className = "breakdown-head";
        const lbl = document.createElement("span");
        lbl.textContent = label;
        const val = document.createElement("strong");
        val.textContent = `${value}%`;
        head.appendChild(lbl);
        head.appendChild(val);

        const track = document.createElement("div");
        track.className = "breakdown-track";
        const fill = document.createElement("div");
        fill.className = `breakdown-fill ${colorClass}`.trim();
        fill.style.width = `${pct}%`;
        track.appendChild(fill);

        row.appendChild(head);
        row.appendChild(track);
        container.appendChild(row);
    });
}


// =====================================
// 1. NAV, 3D CONTROLS, CROP CARDS & PRINT
// =====================================

const mobileMenuBtn = document.getElementById("mobileMenuBtn");
const mainNav = document.getElementById("mainNav");
if (mobileMenuBtn && mainNav) {
    mobileMenuBtn.addEventListener("click", () => {
        const open = mainNav.classList.toggle("is-open");
        mobileMenuBtn.setAttribute("aria-expanded", String(open));
    });
}

const navLinks = document.querySelectorAll(".main-nav .nav-link");
navLinks.forEach((link) => {
    link.addEventListener("click", () => {
        navLinks.forEach((l) => l.classList.remove("is-active"));
        link.classList.add("is-active");
        if (mainNav) mainNav.classList.remove("is-open");
    });
});

// 3D Farmland Controls
const farmResetCamBtn = document.getElementById("farmResetCamBtn");
const farmAutoRotateBtn = document.getElementById("farmAutoRotateBtn");
if (farmResetCamBtn) {
    farmResetCamBtn.addEventListener("click", () => {
        if (window.FarmShift3D) window.FarmShift3D.resetFarmCamera();
    });
}
if (farmAutoRotateBtn) {
    farmAutoRotateBtn.addEventListener("click", () => {
        if (window.FarmShift3D) {
            const rotating = window.FarmShift3D.toggleFarmAutoRotate();
            farmAutoRotateBtn.textContent = rotating ? "Pause Rotation" : "Resume Rotation";
        }
    });
}

// 3D Crop Illustration Quick-Pick Cards
document.querySelectorAll("[data-fill-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
        cropFillTarget = btn.dataset.fillTarget;
        document.querySelectorAll("[data-fill-target]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
    });
});

document.querySelectorAll(".crop-pick-card").forEach((card) => {
    card.addEventListener("click", () => {
        const cropName = card.dataset.crop;
        if (cropFillTarget === "current") {
            document.getElementById("currentCrop").value = cropName;
        } else {
            const prevIds = ["previousCrop1", "previousCrop2", "previousCrop3", "previousCrop4", "previousCrop5"];
            const emptyId = prevIds.find((id) => !document.getElementById(id).value.trim()) || "previousCrop1";
            document.getElementById(emptyId).value = cropName;
        }
        document.querySelectorAll(".crop-pick-card").forEach((c) => c.classList.remove("is-picked"));
        card.classList.add("is-picked");
        syncLiveHud();
    });
});

// Live HUD listeners
[
    "nitrogen", "phosphorus", "potassium", "soilPH",
    "extractedNitrogen", "extractedPhosphorus", "extractedPotassium", "extractedPH",
    "soilType", "waterAvailability", "season", "currentCrop",
].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener("input", syncLiveHud);
        el.addEventListener("change", syncLiveHud);
    }
});

document.querySelectorAll('input[name="priority"]').forEach((box) => {
    box.addEventListener("change", syncLiveHud);
});

// Print / Save PDF buttons
const topPrintBtn = document.getElementById("topPrintBtn");
const printReportBtn = document.getElementById("printReportBtn");
if (topPrintBtn) topPrintBtn.addEventListener("click", () => window.print());
if (printReportBtn) printReportBtn.addEventListener("click", () => window.print());

syncLiveHud();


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
            document.getElementById("heroGpsText").textContent = `GPS: ${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
            document.getElementById("heroGpsDot").classList.add("is-ready");
            document.getElementById("satBeaconText").textContent = `Beacon locked: ${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;

            if (window.FarmShift3D) {
                window.FarmShift3D.setFarmLocation(latitude, longitude);
            }

            setStatus(status, "Location detected successfully!", "success");
            syncLiveHud();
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
    const submitBtnLabel = submitBtn.querySelector("span");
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
    if (submitBtnLabel) submitBtnLabel.textContent = "Analyzing...";
    setStatus(message, "", null);
    result.textContent = "";
    recommendationSection.style.display = "none";
    recommendedCrop.textContent = "--";
    if (topPrintBtn) topPrintBtn.disabled = true;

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

        // STEP 2: Retrieve NASA POWER weather + region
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

        // Populate live Satellite & Hero weather telemetry immediately
        const w = data.weather_data;
        document.getElementById("heroTemp").textContent = `Temp: ${w.average_temperature} °C`;
        document.getElementById("heroRain").textContent = `Rainfall (30d): ${w.total_rainfall} mm`;
        document.getElementById("satTemp").textContent = `${w.average_temperature} °C`;
        document.getElementById("satHumidity").textContent = `${w.average_humidity} %`;
        document.getElementById("satRain").textContent = `${w.total_rainfall} mm`;
        document.getElementById("satSolar").textContent =
            w.average_solar_radiation !== undefined ? `${w.average_solar_radiation} MJ/m²` : "--";
        document.getElementById("satWind").textContent =
            w.average_wind_speed !== undefined ? `${w.average_wind_speed} m/s` : "--";
        const satRegionParts = [
            farmerData.district || (data.region && data.region.district),
            farmerData.state || (data.region && data.region.state),
        ].filter(Boolean);
        document.getElementById("satLocation").textContent = satRegionParts.length
            ? satRegionParts.join(", ")
            : `${farmerLocation.latitude.toFixed(2)}, ${farmerLocation.longitude.toFixed(2)}`;
        document.getElementById("satWindow").textContent =
            w.period_start && w.period_end ? `${w.period_start} to ${w.period_end}` : "Window: 30 days";

        if (window.FarmShift3D) {
            window.FarmShift3D.updateWeather({
                temp: w.average_temperature,
                humidity: w.average_humidity,
                rain: w.total_rainfall,
            });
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

        // STEP 4: Show recommendation results + trigger 3D growing crop
        const topItem = (cropResult.suggestions || [])[0] || null;
        const generatedTime = new Date().toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
        });

        recommendationSection.style.display = "block";
        recommendedCrop.textContent = cropResult.recommended_crop;
        document.getElementById("crop3dTag").textContent = `3D View: ${cropResult.recommended_crop}`;
        document.getElementById("topScoreBadge").textContent = topItem ? `${topItem.score}%` : "--%";
        document.getElementById("reportGeneratedAt").textContent = `Report generated: ${generatedTime}`;
        document.getElementById("printReportDate").textContent = `Generated: ${generatedTime}`;

        if (window.FarmShift3D) {
            window.FarmShift3D.showRecommendedCrop(cropResult.recommended_crop);
        }

        const suggestionList = document.getElementById("cropSuggestions");
        suggestionList.innerHTML = "";
        (cropResult.suggestions || []).forEach((item) => {
            suggestionList.appendChild(renderSuggestionItem(item));
        });

        renderTopBreakdown(topItem ? topItem.details : null);

        const modelWarning = document.getElementById("modelWarning");
        const allWarnings = [...(cropResult.warnings || [])];
        if (data.location_warning) allWarnings.push(data.location_warning);
        modelWarning.textContent = allWarnings.join(" ");

        // Soil dashboard
        document.getElementById("dashNitrogen").textContent = soilResult.soil_data.nitrogen;
        document.getElementById("dashPhosphorus").textContent = soilResult.soil_data.phosphorus;
        document.getElementById("dashPotassium").textContent = soilResult.soil_data.potassium;
        document.getElementById("dashPH").textContent = soilResult.soil_data.ph;

        // Weather dashboard
        document.getElementById("dashTemperature").textContent = `${w.average_temperature} °C`;
        document.getElementById("dashHumidity").textContent = `${w.average_humidity} %`;
        document.getElementById("dashRainfall").textContent = `${w.total_rainfall} mm`;
        document.getElementById("dashSolar").textContent =
            w.average_solar_radiation !== undefined ? `${w.average_solar_radiation} MJ/m²/day` : "--";
        document.getElementById("dashWind").textContent =
            w.average_wind_speed !== undefined ? `${w.average_wind_speed} m/s` : "--";
        document.getElementById("dashPeriod").textContent =
            w.period_start && w.period_end ? `${w.period_start} to ${w.period_end}` : "--";

        // Farm details dashboard
        const regionParts = [cropResult.district, cropResult.state].filter(Boolean);
        document.getElementById("dashRegion").textContent =
            regionParts.length ? regionParts.join(", ") : "India-wide (unspecified)";
        document.getElementById("dashLandArea").textContent = `${data.farmer_data.land_area} acres`;
        document.getElementById("dashSoilType").textContent = farmerData.soil_type;
        document.getElementById("dashWater").textContent = farmerData.water_availability;
        document.getElementById("dashSeason").textContent = cropResult.season_used || farmerData.season;

        // Explanation
        document.getElementById("aiExplanation").textContent =
            `FarmShift AI ranked ${cropResult.candidate_count} eligible crop profiles using ` +
            "NASA POWER recent weather, soil NPK and pH, soil type, water availability, " +
            "detected region, season, and current/previous crop history. Top match: " +
            `${cropResult.recommended_crop}. These are screening scores, not yield probabilities.`;

        recommendationStatus.textContent =
            cropResult.message || "Crop recommendation generated successfully!";

        if (topPrintBtn) {
            topPrintBtn.disabled = false;
            topPrintBtn.title = "Print or save this report as PDF";
        }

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
                throw new Error(rotationData.message || "Crop rotation analysis failed.");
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

        navLinks.forEach((l) => l.classList.remove("is-active"));
        const resNav = document.getElementById("navResultsLink");
        if (resNav) resNav.classList.add("is-active");

        recommendationSection.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
        setStatus(message, error.message, "error");
        console.error("FarmShift AI Error:", error);
        recommendationStatus.textContent = "Unable to generate crop recommendation.";
    } finally {
        submitBtn.disabled = false;
        if (submitBtnLabel) submitBtnLabel.textContent = "Submit Farmer Information";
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
        syncLiveHud();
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
    const btnSpan = extractSoilBtn.querySelector("span");
    if (btnSpan) btnSpan.textContent = "Extracting...";
    setStatus(ocrStatus, "Processing Soil Health Card...", "info");

    try {
        const response = await fetch("/api/soil-upload", {
            method: "POST",
            body: formData,
        });
        const data = await response.json();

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
        if (btnSpan) btnSpan.textContent = "Extract Soil Details";
    }
});
