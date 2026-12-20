let lastWeatherContext = null;

async function getAdvice() {
    const city = document.getElementById("city").value.trim();
    const weatherInfo = document.getElementById("weatherInfo");

    if (city === "") {
        weatherInfo.innerText = "⚠️ Please enter a location (e.g., Jaipur, Kukas, Delhi, London).";
        return;
    }

    weatherInfo.innerText = "Finding location & checking weather...";
    document.getElementById("clothing").innerText = "Checking weather...";
    document.getElementById("safety").innerText = "Loading...";
    document.getElementById("travel").innerText = "Loading...";

    try {
        // Step 1: Global Map Geocoding with smart ranking (India/exact-match aware)
        const queryClean = city.trim();
        const queryLower = queryClean.toLowerCase();

        const [globalRes, indiaRes] = await Promise.all([
            fetch(
                `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=8&q=${encodeURIComponent(queryClean)}`
            ),
            fetch(
                `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=in&q=${encodeURIComponent(queryClean)}`
            )
        ]);

        const globalData = globalRes.ok ? await globalRes.json() : [];
        const indiaData = indiaRes.ok ? await indiaRes.json() : [];

        const combined = [...indiaData, ...globalData];
        if (!combined || combined.length === 0) {
            throw new Error("LOCATION_NOT_FOUND");
        }

        // Deduplicate by place_id / coordinates
        const seen = new Set();
        const candidates = combined.filter((item) => {
            const key = `${item.place_id || ""}_${Number(item.lat).toFixed(3)}_${Number(item.lon).toFixed(3)}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });

        // Score candidates: exact name & India/Jaipur bias for ambiguous short names like "kukas"
        const scorePlace = (item) => {
            let score = 0;
            const name = (item.name || "").toLowerCase();
            const display = (item.display_name || "").toLowerCase();
            const countryCode = (item.address?.country_code || "").toLowerCase();

            if (name === queryLower) score += 50;
            else if (name.startsWith(queryLower)) score += 25;
            else if (display.includes(queryLower)) score += 10;

            if (countryCode === "in") score += 35;
            if (display.includes("rajasthan")) score += 20;
            if (display.includes("jaipur")) score += 15;

            // Penalize obvious unrelated prefix matches when user typed a short word
            if (queryLower.length <= 6 && name !== queryLower && !display.includes(", india")) {
                score -= 20;
            }

            return score;
        };

        candidates.sort((a, b) => scorePlace(b) - scorePlace(a));
        const place = candidates[0];

        const lat = Number(place.lat);
        const lon = Number(place.lon);
        const parts = (place.display_name || queryClean).split(",").map((s) => s.trim());
        const displayName = parts.slice(0, 3).join(", ");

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

        const finalCity = advice.city || displayName;
        const finalTemp = advice.temperature ?? temp;
        const finalWind = advice.wind ?? wind;
        const finalRisk = advice.cold_risk || "N/A";

        // Save context for the AI Chatbot
        lastWeatherContext = {
            city: finalCity,
            temp: finalTemp,
            wind: finalWind,
            risk: finalRisk,
            clothing: advice.clothing,
            safety: advice.safety,
            travel: advice.travel
        };

        weatherInfo.innerText =
            `📍 ${finalCity} | 🌡️ ${finalTemp}°C | 💨 Wind: ${finalWind} km/h | ⚠️ Cold Risk: ${finalRisk}`;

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

    if (!input || !chatBox) return;

    const message = input.value.trim();

    if (message === "") {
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

function getWinterResponse(rawMessage) {
    const message = rawMessage.toLowerCase().trim();
    const hasAny = (words) => words.some((w) => message.includes(w));

    // Detect if user is typing in Hinglish
    const isHinglish = hasAny([
        "kya", "hai", "hain", "mein", "kaise", "kaisa", "kaisi", "karu", "kare",
        "pehnu", "pehan", "thand", "mausam", "kohra", "dhundh", "kapde", "bata",
        "btao", "chahiye", "raha", "rahi", "lag", "subah", "raat", "shaam",
        "paani", "khaana", "safar", "barf", "bimar", "zukaam", "khansi", "bacha",
        "nhi", "nahi", "kuch", "bhai", "yaar", "aaj", "yeh", "ye"
    ]);

    // 1. About Website / How it works / AWS / Developer
    if (hasAny(["about", "website", "app", "wintercare", "what is this", "how does this work", "kya karti hai", "kya hai ye", "aws", "lambda", "api", "developer", "kisne banaya", "features"])) {
        if (isHinglish) {
            return "WinterCare AI ek smart winter safety, clothing aur travel assistant hai. Upar koi bhi city ya area daalo—ye OpenStreetMap + Open-Meteo se live weather nikalta hai aur AWS Lambda backend se kapde, health safety aur travel tips deta hai. Main tumhe winter se related koi bhi sawaal ka turant jawab de sakta hoon!";
        }
        return "WinterCare AI is a smart winter safety, clothing, and travel assistant built on AWS Lambda and API Gateway. Enter any city or area above to get live weather (via OpenStreetMap Nominatim & Open-Meteo) along with personalized clothing, health safety, and travel recommendations.";
    }

    // 2. Greetings / intro
    if (hasAny(["hello", "hi", "hey", "namaste", "hii", "kaise ho", "kya haal"])) {
        if (isHinglish) {
            return "Namaste! Main WinterCare AI hoon. Mujhse thand ke kapde, kohre (fog) me driving, bike ride, health safety, dry skin, garam khaana, ya live mausam ke baare me kuch bhi pooch sakte ho!";
        }
        return "Hello! I am WinterCare AI. Ask me about winter clothing, fog driving, bike/car travel, health safety, dry skin, warm foods, or live weather for your city!";
    }

    // 3. Thanks / bye
    if (hasAny(["thank", "shukriya", "dhanyawad", "bye", "ok", "theek hai", "acha", "mast", "badhiya"])) {
        if (isHinglish) {
            return "Welcome bhai! Apna khayal rakho, garam raho aur safe travel karo. Kuch aur poochna ho toh bata dena!";
        }
        return "You're welcome! Stay warm and safe this winter. Let me know if you need anything else.";
    }

    // 4. Live weather / current city query
    if (hasAny(["weather", "mausam", "temperature", "temp", "kitni thand", "how cold", "current"])) {
        if (lastWeatherContext) {
            if (isHinglish) {
                return `${lastWeatherContext.city} mein abhi ${lastWeatherContext.temp}°C hai aur hawa ki speed ${lastWeatherContext.wind} km/h hai (Cold Risk: ${lastWeatherContext.risk}). Clothing tip: ${lastWeatherContext.clothing}`;
            }
            return `In ${lastWeatherContext.city}, it is currently ${lastWeatherContext.temp}°C with wind at ${lastWeatherContext.wind} km/h (Cold Risk: ${lastWeatherContext.risk}). Clothing tip: ${lastWeatherContext.clothing}`;
        }
        if (isHinglish) {
            return "Live mausam dekhne ke liye upar search box mein apni city ya area ka naam daalkar 'Get Winter Advice' par click karo!";
        }
        return "To check live weather, enter your city or area name in the search box above and click 'Get Winter Advice'!";
    }

    // 5. Fog + Clothing
    if (hasAny(["fog", "foggy", "kohra", "dhundh"]) && hasAny(["warm", "wear", "clothes", "kapde", "jacket", "layer", "pehnu"])) {
        if (isHinglish) {
            return "Kohre (fog) mein thermal innerwear, garam sweater, windproof jacket, gloves aur kaan dhakne ke liye cap ya scarf zaroor pehno taaki thandi hawa na lage.";
        }
        return "In foggy weather, wear thermal innerwear, a warm sweater, a windproof outer jacket, gloves, and a scarf or cap to cover your ears and retain body heat.";
    }

    // 6. Fog + Driving / Travel
    if (hasAny(["fog", "foggy", "kohra", "dhundh", "visibility"])) {
        if (isHinglish) {
            return "Kohre mein gaadi dheere chalao, dusre vehicles se safe distance rakho, low-beam ya fog lights use karo aur achanak brake mat maaro. Bike ya paidal ho toh bright/reflective kapde pehno.";
        }
        return "In foggy conditions, drive slowly, keep a safe distance, use low-beam or fog lights, avoid sudden braking, and wear reflective clothing if you're on a bike or walking.";
    }

    // 7. Bike / Scooter / Two-wheeler riding
    if (hasAny(["bike", "scooter", "scooty", "two wheeler", "ride", "riding"])) {
        if (isHinglish) {
            return "Sardi mein bike chalate time windproof jacket, full-finger gloves, neck warmer/muffler, mote socks aur helmet visor saaf rakhna zaroori hai. Subah ki geeli sadak par speed kam rakho.";
        }
        return "For winter bike rides, wear a windproof jacket, full-finger gloves, a neck warmer/balaclava, thick socks, and keep your helmet visor clean for fog visibility. Ride slower on damp morning roads.";
    }

    // 8. Snow / Hill station
    if (hasAny(["snow", "barf", "shimla", "manali", "kashmir", "hill", "pahad"])) {
        if (isHinglish) {
            return "Barf ya hill station par 3 layers pehno (thermal + sweater/fleece + waterproof jacket), grip wale waterproof shoes, woolen socks aur gloves rakho. Nikalne se pehle road alerts check kar lena.";
        }
        return "In snowy or hill-station weather, wear 3 layers (thermal + fleece/sweater + waterproof jacket), waterproof shoes with good grip, woolen socks, and gloves. Check road closure alerts before travelling.";
    }

    // 9. Clothing / What to wear / Layering
    if (hasAny(["clothes", "wear", "outfit", "kapde", "jacket", "sweater", "layer", "thermal", "shoes", "pehnu", "pehan"])) {
        if (lastWeatherContext) {
            if (isHinglish) {
                return `${lastWeatherContext.city} (${lastWeatherContext.temp}°C) ke hisaab se: ${lastWeatherContext.clothing}`;
            }
            return `Based on ${lastWeatherContext.city} (${lastWeatherContext.temp}°C): ${lastWeatherContext.clothing}`;
        }
        if (isHinglish) {
            return "Thand se bachne ke liye layering best hai: andar thermal, upar sweater ya fleece, aur sabse upar windproof jacket. Saath mein socks, gloves aur cap/scarf zaroor rakho.";
        }
        return "Use layering to stay warm: start with thermal innerwear, add a sweater or fleece, and top with a windproof jacket. Don't forget warm socks, gloves, and a cap/scarf.";
    }

    // 10. Travel / Road / Car
    if (hasAny(["travel", "road", "trip", "safar", "car", "drive", "highway", "ghumne"])) {
        if (lastWeatherContext) {
            if (isHinglish) {
                return `${lastWeatherContext.city} mein travel ke liye: ${lastWeatherContext.travel}`;
            }
            return `For ${lastWeatherContext.city}: ${lastWeatherContext.travel}`;
        }
        if (isHinglish) {
            return "Winter travel se pehle mausam aur fog check kar lo, phone full charge rakho, brakes/tyres/wipers check karo aur ek extra jacket aur paani saath rakho.";
        }
        return "Before winter travel, check live weather and fog conditions, keep your phone charged, check brakes/tyres/wipers, and carry an extra jacket and water.";
    }

    // 11. Health / Cold / Cough / Hypothermia
    if (hasAny(["health", "safety", "sick", "bimar", "cough", "khansi", "fever", "zukaam", "hypothermia", "frostbite", "sardi", "jukam", "gala"])) {
        if (isHinglish) {
            return "Garam raho, jyada der thand mein mat ruko, garam paani/soups piyo aur haath regularly dho. Agar bahut jyada kapkapi, chakkar ya sunnpan (numbness) ho toh turant doctor se milo.";
        }
        return "Stay warm, avoid prolonged cold exposure, drink warm fluids, and wash hands often. If you experience heavy shivering, confusion, or numbness, seek medical help immediately.";
    }

    // 12. Skin / Lips / Hydration
    if (hasAny(["skin", "dry", "lips", "cream", "moisturizer", "water", "paani", "hydration", "hoth"])) {
        if (isHinglish) {
            return "Thand mein skin jaldi dry hoti hai—nahane ke turant baad moisturizer aur lip balm lagao, bahut garam paani se mat nahao, aur pyaas na lage tab bhi paani peete raho.";
        }
        return "Cold air dries out skin quickly—use a good moisturizer right after bathing, apply lip balm, avoid very hot showers, and keep drinking water even if you don't feel thirsty.";
    }

    // 13. Food / Drinks
    if (hasAny(["food", "eat", "drink", "chai", "tea", "soup", "khaana", "diet", "garam"])) {
        if (isHinglish) {
            return "Sardi mein garam soup, adrak wali chai, seasonal sabziyan, dry fruits/nuts aur protein-rich khaana body ko andar se garam aur energetic rakhta hai.";
        }
        return "Warm soups, ginger tea, seasonal vegetables, nuts, and balanced protein meals help keep your body energized and warm in winter.";
    }

    // 14. Morning / Night / Early hours
    if (hasAny(["morning", "subah", "night", "raat", "evening", "shaam"])) {
        if (isHinglish) {
            return "Subah aur der raat sabse jyada thand aur kohra hota hai. Ek extra windproof layer pehno, kaan dhak kar rakho, aur safar ke liye thoda extra time le kar niklo.";
        }
        return "Early mornings and late nights are the coldest and foggiest. Add an extra windproof layer, cover your ears, and allow extra time if travelling.";
    }

    // 15. Kids / Elderly / Parents
    if (hasAny(["kid", "child", "baby", "bacha", "bachon", "elderly", "old", "parents", "senior", "dada", "dadi"])) {
        if (isHinglish) {
            return "Bachon aur buzurgon ko thand jaldi lagti hai. Unhein soft garam layers pehnao, sir aur pair hamesha dhak kar rakho, aur subah ki tej thand mein bahar jaane se bachao.";
        }
        return "Children and older adults lose body heat faster. Dress them in soft, breathable warm layers, keep their head and feet covered, and avoid long outdoor exposure early in the morning.";
    }

    // 16. General cold / wind
    if (hasAny(["cold", "thand", "temperature", "temp", "chilly", "freeze", "wind", "hawa", "sardi"])) {
        if (isHinglish) {
            return "Thand ya tej hawa mein layered garam kapde aur windproof jacket pehno, aur sir/haath dhak kar rakho. Exact live advice ke liye upar apni city search karo!";
        }
        return "In cold or windy weather, wear layered warm clothing, a windproof jacket, and cover your head and hands. Enter your city above to get exact live weather and personalized advice!";
    }

    // Smart fallback (Hinglish or English)
    if (isHinglish) {
        return "Main winter kapde, kohre (fog) mein driving, bike ride, barf, health safety, dry skin, garam khaana, is website ke features aur live mausam ke baare mein bata sakta hoon. Poochho jaise: 'Aaj kya pehnu?', 'Bike pe thand se kaise bache?' ya 'Ye website kya karti hai?'";
    }
    return "I can help with winter clothing, fog driving, bike/car travel, snow, health safety, dry skin, warm food, how this website works, and live city weather. Try asking 'What should I wear today?' or 'How does WinterCare AI work?'";
}

// Allow pressing Enter inside the chat input box
document.addEventListener("DOMContentLoaded", () => {
    const input = document.getElementById("userMessage");
    if (input) {
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                sendMessage();
            }
        });
    }
});