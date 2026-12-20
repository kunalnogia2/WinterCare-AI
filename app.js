async function getAdvice() {
    const city = document.getElementById("city").value.trim();
    const weatherInfo = document.getElementById("weatherInfo");

    if (city === "") {
        weatherInfo.innerText = "⚠️ Please enter a city name (e.g., Jaipur, Delhi, Shimla).";
        return;
    }

    weatherInfo.innerText = "Checking weather...";
    document.getElementById("clothing").innerText = "Checking weather...";
    document.getElementById("safety").innerText = "Loading...";
    document.getElementById("travel").innerText = "Loading...";

    try {
        const weatherResponse = await fetch(
            `https://wttr.in/${encodeURIComponent(city)}?format=j1`
        );

        if (!weatherResponse.ok) {
            throw new Error("CITY_NOT_FOUND");
        }

        const weatherData = await weatherResponse.json();

        if (!weatherData.current_condition || weatherData.current_condition.length === 0) {
            throw new Error("CITY_NOT_FOUND");
        }

        const current = weatherData.current_condition[0];
        const temp = Number(current.temp_C);
        const wind = Number(current.windspeedKmph);
        const matchedCity =
            weatherData.nearest_area &&
            weatherData.nearest_area[0] &&
            weatherData.nearest_area[0].areaName &&
            weatherData.nearest_area[0].areaName[0]
                ? weatherData.nearest_area[0].areaName[0].value
                : city;
if (
            !matchedCity.toLowerCase().includes(city.toLowerCase()) &&
            !city.toLowerCase().includes(matchedCity.toLowerCase())
        ) {
            throw new Error("CITY_NOT_FOUND");
        }
        const backendResponse = await fetch(
            "https://knkddz8qhl.execute-api.ap-southeast-2.amazonaws.com/advice",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    city: matchedCity,
                    temperature: temp,
                    wind: wind
                })
            }
        );

        if (!backendResponse.ok) {
            throw new Error("Backend unavailable");
        }

        const advice = await backendResponse.json();

        weatherInfo.innerText =
            `📍 ${advice.city || matchedCity} | 🌡️ ${advice.temperature ?? temp}°C | 💨 Wind: ${advice.wind ?? wind} km/h | ⚠️ Cold Risk: ${advice.cold_risk || "N/A"}`;

        document.getElementById("clothing").innerText = advice.clothing;
        document.getElementById("safety").innerText = advice.safety;
        document.getElementById("travel").innerText = advice.travel;

        console.log("Backend Response:", advice);

    } catch (error) {
        console.error(error);

        weatherInfo.innerText =
            "⚠️ City not found. Please enter a major city name (e.g., Jaipur, Delhi, Shimla).";

        document.getElementById("clothing").innerText =
            "Unable to fetch recommendations for this location.";

        document.getElementById("safety").innerText =
            "Please try entering a valid city name.";

        document.getElementById("travel").innerText =
            "Check your local weather for exact area updates.";
    }
}