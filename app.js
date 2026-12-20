const API_BASE = "https://knkddz8qhl.execute-api.ap-southeast-2.amazonaws.com";

let lastWeatherContext = null;
let chatHistory = [];

const FALLBACK_COORDS = {
    jaipur: { lat: 26.9124, lon: 75.7873, displayName: "Jaipur, Rajasthan" },
    amer: { lat: 26.9855, lon: 75.8513, displayName: "Amer, Jaipur" },
    amber: { lat: 26.9855, lon: 75.8513, displayName: "Amer, Jaipur" },
    kukas: { lat: 27.04, lon: 75.9, displayName: "Kukas, Jaipur" },
    kotputli: { lat: 27.7016, lon: 76.1977, displayName: "Kotputli, Rajasthan" },
    delhi: { lat: 28.6139, lon: 77.209, displayName: "New Delhi, Delhi" },
    "new delhi": { lat: 28.6139, lon: 77.209, displayName: "New Delhi, Delhi" },
    jammu: { lat: 32.7266, lon: 74.857, displayName: "Jammu, Jammu & Kashmir" },
    shimla: { lat: 31.1048, lon: 77.1734, displayName: "Shimla, Himachal Pradesh" },
    manali: { lat: 32.2432, lon: 77.1892, displayName: "Manali, Himachal Pradesh" },
    srinagar: { lat: 34.0837, lon: 74.7973, displayName: "Srinagar, Jammu & Kashmir" },
    mumbai: { lat: 19.076, lon: 72.8777, displayName: "Mumbai, Maharashtra" },
    london: { lat: 51.5072, lon: -0.1276, displayName: "London, United Kingdom" }
};

function cleanPlaceName(rawName, fallback = "") {
    if (!rawName) return fallback;
    const parts = rawName
        .split(",")
        .map((p) => p.trim())
        .filter((p) => p && !/[\u0900-\u097F]/.test(p));
    return (parts.slice(0, 2).join(", ") || fallback).trim();
}

function escapeHtml(text) {
    return String(text || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatBotReply(text) {
    const safe = escapeHtml(text);
    return safe
        .replace(/^###\s+(.*)$/gm, "<strong>$1</strong>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\n/g, "<br>");
}

function buildRuleAdvice(city, temp, wind) {
    let risk = "LOW";
    let clothing = "Light layers or a casual jacket are enough for mornings and evenings.";
    let safety = "Stay hydrated and use moisturizer in dry winter air.";
    let travel = "Normal travel conditions; carry a light jacket if returning late.";

    if (temp <= 8) {
        risk = "HIGH";
        clothing = "Wear thermal innerwear, a heavy sweater, windproof jacket, gloves, and a cap.";
        safety = "Limit early morning/night exposure and drink warm fluids.";
        travel = "Watch out for dense fog and icy patches; drive slowly with fog lights.";
    } else if (temp <= 15) {
        risk = "MODERATE";
        clothing = "Wear a warm sweater or layered jacket, especially in the morning and evening.";
        safety = "Stay hydrated and keep your ears/chest covered in windy weather.";
        travel = "Check visibility before early morning travel and keep an extra layer handy.";
    }

    if (wind > 25) {
        safety += " Strong winds can increase chill; wear wind-resistant outer layers.";
    }

    return { city, temperature: temp, wind, cold_risk: risk, clothing, safety, travel };
}

async function resolveOpenMeteo(queryClean) {
    const url =
        `https://geocoding-api.open-meteo.com/v1/search` +
        `?name=${encodeURIComponent(queryClean)}&count=8&language=en&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    return results.map((item) => ({
        lat: Number(item.latitude),
        lon: Number(item.longitude),
        name: item.name || "",
        display_name: [item.name, item.admin1, item.country].filter(Boolean).join(", "),
        country_code: (item.country_code || "").toLowerCase()
    }));
}

async function resolveNominatim(queryClean) {
    const headers = { Accept: "application/json" };
    const [globalRes, indiaRes] = await Promise.allSettled([
        fetch(
            `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&accept-language=en&limit=8&q=${encodeURIComponent(queryClean)}`,
            { headers }
        ),
        fetch(
            `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&accept-language=en&limit=5&countrycodes=in&q=${encodeURIComponent(queryClean)}`,
            { headers }
        )
    ]);

    const globalData =
        globalRes.status === "fulfilled" && globalRes.value.ok
            ? await globalRes.value.json()
            : [];
    const indiaData =
        indiaRes.status === "fulfilled" && indiaRes.value.ok
            ? await indiaRes.value.json()
            : [];

    return [...indiaData, ...globalData].map((item) => ({
        lat: Number(item.lat),
        lon: Number(item.lon),
        name: item.name || "",
        display_name: item.display_name || "",
        country_code: (item.address?.country_code || "").toLowerCase()
    }));
}

async function resolveLocation(rawQuery) {
    const queryClean = String(rawQuery || "").trim();
    if (!queryClean) throw new Error("LOCATION_EMPTY");
    const queryLower = queryClean.toLowerCase();

    let combined = [];
    try {
        combined = await resolveOpenMeteo(queryClean);
    } catch (_) {
        combined = [];
    }

    if (!combined.length) {
        try {
            combined = await resolveNominatim(queryClean);
        } catch (_) {
            combined = [];
        }
    }

    const valid = combined.filter(
        (item) => Number.isFinite(item.lat) && Number.isFinite(item.lon)
    );

    if (!valid.length) {
        const preset = FALLBACK_COORDS[queryLower];
        if (preset) return preset;
        throw new Error(`GEOCODE_EMPTY: ${queryClean}`);
    }

    const seen = new Set();
    const candidates = valid.filter((item) => {
        const key = `${item.lat.toFixed(3)}_${item.lon.toFixed(3)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });

    const scorePlace = (item) => {
        let score = 0;
        const name = (item.name || "").toLowerCase();
        const display = (item.display_name || "").toLowerCase();
        const cc = item.country_code || "";

        if (name === queryLower) score += 50;
        else if (name.startsWith(queryLower)) score += 25;
        else if (display.includes(queryLower)) score += 10;

        if (cc === "in" || display.includes(", india")) score += 35;
        if (display.includes("rajasthan")) score += 20;
        if (display.includes("jaipur")) score += 15;
        if (queryLower.length <= 6 && name !== queryLower && !display.includes(", india")) {
            score -= 20;
        }
        return score;
    };

    candidates.sort((a, b) => scorePlace(b) - scorePlace(a));
    const place = candidates[0];
    const displayName = cleanPlaceName(place.display_name, queryClean);

    return { lat: place.lat, lon: place.lon, displayName };
}

async function fetchWeatherBundle(lat, lon) {
    const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,wind_speed_10m,relative_humidity_2m` +
        `&hourly=temperature_2m,wind_speed_10m` +
        `&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max` +
        `&past_days=3&forecast_days=6&timezone=auto`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`WEATHER_HTTP_${res.status}`);
    return await res.json();
}

async function getAdvice() {
    const cityInput = document.getElementById("city");
    const weatherInfo = document.getElementById("weatherInfo");
    const city = cityInput ? cityInput.value.trim() : "";

    if (!city) {
        weatherInfo.innerText = "Please enter a location (e.g., Jaipur, Kukas, Delhi, Jammu).";
        return;
    }

    weatherInfo.innerText = "Finding location & checking weather...";
    document.getElementById("clothing").innerText = "Checking weather...";
    document.getElementById("safety").innerText = "Loading...";
    document.getElementById("travel").innerText = "Loading...";

    try {
        const { lat, lon, displayName } = await resolveLocation(city);
        const weatherData = await fetchWeatherBundle(lat, lon);
        const temp = Math.round(Number(weatherData.current.temperature_2m));
        const wind = Math.round(Number(weatherData.current.wind_speed_10m));

        let advice = null;
        try {
            const backendResponse = await fetch(`${API_BASE}/advice`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ city: displayName, temperature: temp, wind })
            });
            if (backendResponse.ok) {
                advice = await backendResponse.json();
            }
        } catch (_) {
            advice = null;
        }

        if (!advice) {
            advice = buildRuleAdvice(displayName, temp, wind);
        }

        const finalCity = cleanPlaceName(advice.city, displayName);
        const finalTemp = advice.temperature ?? temp;
        const finalWind = advice.wind ?? wind;
        const finalRisk = advice.cold_risk || "N/A";

        lastWeatherContext = {
            city: finalCity,
            lat,
            lon,
            temp: finalTemp,
            wind: finalWind,
            risk: finalRisk,
            clothing: advice.clothing,
            safety: advice.safety,
            travel: advice.travel,
            bundle: weatherData
        };

        weatherInfo.innerText =
            `${finalCity} | ${finalTemp}°C | Wind: ${finalWind} km/h | Cold Risk: ${finalRisk}`;
        document.getElementById("clothing").innerText = advice.clothing;
        document.getElementById("safety").innerText = advice.safety;
        document.getElementById("travel").innerText = advice.travel;
    } catch (error) {
        console.error("getAdvice error:", error);
        weatherInfo.innerText = `${error.message || "Location not found on the map."}`;
        document.getElementById("clothing").innerText = "Unable to fetch recommendations for this location.";
        document.getElementById("safety").innerText = "Please check spelling or network and try again.";
        document.getElementById("travel").innerText = "Check your local weather for exact area updates.";
    }
}

function extractCityQuick(text) {
    const match = text.match(
        /(?:in|at|for|of|kal|aaj|abhi)\s+(?:[a-zA-Z]+\s+)?([a-zA-Z]{2,20})(?=\s+(?:me|mein|ka|ki|ke|jaunga|jaungi|jana|subah|morning|weather|temp|forecast|to)|$)/i
    );
    const ignore = new Set(["kya", "hai", "aaj", "kal", "abhi", "subah", "morning", "weather", "temp", "me", "mein", "to"]);
    if (match && !ignore.has(match[1].toLowerCase())) return match[1];
    return null;
}

async function sendMessage() {
    const input = document.getElementById("userMessage");
    const chatBox = document.getElementById("chatBox");
    if (!input || !chatBox) return;

    const message = input.value.trim();
    if (!message) return;

    const userDiv = document.createElement("div");
    userDiv.className = "user-message";
    userDiv.innerText = message;
    chatBox.appendChild(userDiv);
    input.value = "";

    const botDiv = document.createElement("div");
    botDiv.className = "bot-message";
    botDiv.innerText = "Thinking...";
    chatBox.appendChild(botDiv);
    chatBox.scrollTop = chatBox.scrollHeight;

    chatHistory.push({ role: "user", content: message });

    let weatherPayload = lastWeatherContext?.bundle || null;
    let activeCity = lastWeatherContext?.city || null;

    const mentionedCity = extractCityQuick(message);
    if (mentionedCity) {
        try {
            const loc = await resolveLocation(mentionedCity);
            weatherPayload = await fetchWeatherBundle(loc.lat, loc.lon);
            activeCity = loc.displayName;
            lastWeatherContext = {
                ...(lastWeatherContext || {}),
                city: activeCity,
                bundle: weatherPayload
            };
        } catch (_) {}
    }

    try {
        const res = await fetch(`${API_BASE}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message,
                history: chatHistory.slice(-8),
                city: activeCity,
                weather: weatherPayload
            })
        });

        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const data = await res.json();
        const reply = data.reply || "No response received.";
        chatHistory.push({ role: "assistant", content: reply });
        botDiv.innerHTML = formatBotReply(reply);
    } catch (err) {
        console.error("sendMessage error:", err);
        const fallback = buildLocalFallback(message, activeCity, weatherPayload);
        botDiv.innerHTML = `${formatBotReply(fallback)}<br><small>DEBUG: ${escapeHtml(err.message)}</small>`;
    }

    chatBox.scrollTop = chatBox.scrollHeight;
}

function buildLocalFallback(message, city, bundle) {
    const lower = message.toLowerCase();
    const isHindi = /[\u0900-\u097F]/.test(message);
    const isHinglish = /\b(kya|hai|kal|aaj|subah|morning|me|mein|ka|ki|ke|bata|thand|mausam|jaunga|jaungi)\b/.test(lower);

    if (bundle?.daily && bundle?.hourly) {
        const dates = bundle.daily.time;
        const mins = bundle.daily.temperature_2m_min;
        const maxs = bundle.daily.temperature_2m_max;
        const targetDay = lower.includes("kal") || lower.includes("tomorrow") ? 4 : 3;
        const dayStr = dates[targetDay] || dates[0];
        const slot = lower.includes("morning") || lower.includes("subah") ? `${dayStr}T07:00` : null;
        let slotTemp = null;
        if (slot) {
            const idx = bundle.hourly.time.indexOf(slot);
            if (idx !== -1) slotTemp = Math.round(bundle.hourly.temperature_2m[idx]);
        }

        const placeLabel = city || "Selected location";
        if (isHindi) {
            return `${placeLabel} (${dayStr}): न्यूनतम ${Math.round(mins[targetDay])}°C, अधिकतम ${Math.round(maxs[targetDay])}°C${slotTemp !== null ? `, सुबह ~7 बजे लगभग ${slotTemp}°C` : ""}.`;
        }
        if (isHinglish) {
            return `${placeLabel} (${dayStr}): Min ${Math.round(mins[targetDay])}°C / Max ${Math.round(maxs[targetDay])}°C${slotTemp !== null ? `, morning ~7 AM approx ${slotTemp}°C` : ""}. Light thermal + jacket rakho.`;
        }
        return `${placeLabel} (${dayStr}): Min ${Math.round(mins[targetDay])}°C / Max ${Math.round(maxs[targetDay])}°C${slotTemp !== null ? `, around 7 AM approx ${slotTemp}°C` : ""}.`;
    }

    return isHindi
        ? "कृपया शहर का नाम बताएं (जैसे: कोटपूतली, आमेर, जयपुर) या AWS /chat रूट कनेक्ट करें।"
        : "Please mention a city (e.g., Kotputli, Amer, Jaipur) or check the AWS /chat endpoint.";
}

document.addEventListener("DOMContentLoaded", () => {
    const chatInput = document.getElementById("userMessage");
    if (chatInput) {
        chatInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                sendMessage();
            }
        });
    }

    const cityInput = document.getElementById("city");
    if (cityInput) {
        cityInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                getAdvice();
            }
        });
    }
});