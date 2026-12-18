async function getAdvice() {
    const city = document.getElementById("city").value.trim();

    if (city === "") {
        alert("Please enter your city!");
        return;
    }

    document.getElementById("clothing").innerText = "Checking weather...";
    document.getElementById("safety").innerText = "Loading...";
    document.getElementById("travel").innerText = "Loading...";

    try {
        const weatherResponse = await fetch(
            `https://wttr.in/${encodeURIComponent(city)}?format=j1`
        );

        if (!weatherResponse.ok) {
            throw new Error("Weather unavailable");
        }

        const weatherData = await weatherResponse.json();

        const current = weatherData.current_condition[0];

        const temp = Number(current.temp_C);
        const wind = Number(current.windspeedKmph);

        const backendResponse = await fetch(
            "https://knkddz8qhl.execute-api.ap-southeast-2.amazonaws.com/advice",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    city: city,
                    temperature: temp,
                    wind: wind
                })
            }
        );

        if (!backendResponse.ok) {
            throw new Error("Backend unavailable");
        }

        const advice = await backendResponse.json();

        document.getElementById("clothing").innerText =
            advice.clothing;
document.getElementById("weatherInfo").innerText =
    `📍 ${advice.city || city} | 🌡️ ${advice.temperature ?? temp}°C | 💨 Wind: ${advice.wind ?? wind} km/h | ⚠️ Cold Risk: ${advice.cold_risk || "N/A"}`;
        document.getElementById("safety").innerText =
            advice.safety;

        document.getElementById("travel").innerText =
            advice.travel;

        console.log("Backend Response:", advice);

    } catch (error) {
        console.error(error);

        document.getElementById("clothing").innerText =
            "Unable to fetch recommendations.";

        document.getElementById("safety").innerText =
            "Please try again.";

        document.getElementById("travel").innerText =
            "Check your local weather.";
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