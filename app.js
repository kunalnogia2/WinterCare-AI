async function getAdvice() {
    const city = document.getElementById("city").value.trim();
    const weatherInfo = document.getElementById("weatherInfo");

    if (city === "") {
        weatherInfo.innerText = "⚠️ Please enter a location (e.g., Jaipur, Dhawas, Delhi).";
        return;
    }

    weatherInfo.innerText = "Finding location & checking weather...";
    document.getElementById("clothing").innerText = "Checking weather...";
    document.getElementById("safety").innerText = "Loading...";
    document.getElementById("travel").innerText = "Loading...";

    try {
        // Step 1: Map Geocoding (OpenStreetMap Nominatim - exact GPS coordinates)
        const geoResponse = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(city)}`
        );

        if (!geoResponse.ok) {
            throw new Error("LOCATION_LOOKUP_FAILED");
        }

        const geoData = await geoResponse.json();

        if (!geoData || geoData.length === 0) {
            throw new Error("LOCATION_NOT_FOUND");
        }

        const place = geoData[0];
        const lat = Number(place.lat);
        const lon = Number(place.lon);
        const displayName = place.display_name.split(",").slice(0, 2).join(", ");

        // Step 2: Live Weather from Open-Meteo using exact coordinates
        const weatherResponse = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m`
        );

        if (!weatherResponse.ok) {
            throw new Error("WEATHER_UNAVAILABLE");
        }

        const weatherData = await weatherResponse.json();
        const temp = Math.round(Number(weatherData.current.temperature_2m));
        const wind = Math.round(Number(weatherData.current.wind_speed_10m));

        // Step 3: Send exact weather to your AWS Lambda backend
        const backendResponse = await fetch(
            "https://knkddz8qhl.execute-api.ap-southeast-2.amazonaws.com/advice",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    city: displayName,
                    temperature: temp,
                    wind: wind
                })
            }
        );

        if (!backendResponse.ok) {
            throw new Error("BACKEND_UNAVAILABLE");
        }

        const advice = await backendResponse.json();

        weatherInfo.innerText =
            `📍 ${advice.city || displayName} | 🌡️ ${advice.temperature ?? temp}°C | 💨 Wind: ${advice.wind ?? wind} km/h | ⚠️ Cold Risk: ${advice.cold_risk || "N/A"}`;

        document.getElementById("clothing").innerText = advice.clothing;
        document.getElementById("safety").innerText = advice.safety;
        document.getElementById("travel").innerText = advice.travel;

    } catch (error) {
        console.error(error);

        weatherInfo.innerText =
            "⚠️ Location not found on the map. Please enter a real city, town, or area name.";
        document.getElementById("clothing").innerText =
            "Unable to fetch recommendations for this location.";
        document.getElementById("safety").innerText =
            "Please check the spelling and try again.";
        document.getElementById("travel").innerText =
            "Check your local weather for exact area updates.";
    }
}

function sendMessage() {
    const input = document.getElementById("userMessage");
    const chatBox = document.getElementById("chatBox");

    const message = input.value.trim();

    if (message === "") {
        alert("Please enter a question!");
        return;
    }

    // User message show karo
    const userDiv = document.createElement("div");
    userDiv.className = "user-message";
    userDiv.innerText = message;
    chatBox.appendChild(userDiv);

    // Bot response
    const botDiv = document.createElement("div");
    botDiv.className = "bot-message";
    botDiv.innerText = getWinterResponse(message);
    chatBox.appendChild(botDiv);

    input.value = "";
    chatBox.scrollTop = chatBox.scrollHeight;
}

function getWinterResponse(message) {
    message = message.toLowerCase();

    if (message.includes("fog") && (message.includes("warm") || message.includes("wear") || message.includes("clothes"))) {
        return "In foggy weather, wear layered thermals, a windproof jacket, scarf, gloves and cover your ears to retain body heat.";
    }

    if (message.includes("cold") || message.includes("temperature")) {
        return "In cold weather, wear warm layers, a jacket, gloves and cover your head. Check the current temperature before going outside.";
    }

    if (message.includes("clothes") || message.includes("wear")) {
        return "Wear thermal clothing, a warm sweater, a jacket, socks and gloves. Use multiple layers to stay warm.";
    }

    if (message.includes("travel") || message.includes("road")) {
        return "Before winter travel, check weather and road conditions, keep your phone charged and carry warm clothes.";
    }

    if (message.includes("fog")) {
        return "In foggy conditions, drive slowly, maintain safe distance, use fog lights if available and avoid sudden braking.";
    }

    if (message.includes("health") || message.includes("safety")) {
        return "Stay warm, drink enough water and avoid prolonged exposure to extreme cold. Seek medical help if you experience signs of hypothermia.";
    }

    if (message.includes("snow")) {
        return "During snowfall, wear waterproof warm clothing and shoes with good grip. Check local travel advisories before leaving.";
    }

    if (message.includes("hello") || message.includes("hi")) {
        return "Hello! I am WinterCare AI. Ask me about winter clothing, cold weather safety, fog or travel tips.";
    }

    return "I can help with winter clothing, cold weather safety, fog, snow and travel. Please ask me a winter-related question!";
}