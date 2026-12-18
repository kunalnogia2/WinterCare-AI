from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)
CORS(app)


@app.route("/")
def home():
    return jsonify({
        "project": "WinterCare AI",
        "status": "Running",
        "version": "2.0"
    })


@app.route("/health")
def health():
    return jsonify({
        "status": "healthy",
        "service": "WinterCare API"
    })


@app.route("/api/advice", methods=["POST"])
def winter_advice():

    data = request.get_json(silent=True) or {}

    city = data.get("city", "Unknown")

    try:
        temp = float(data.get("temperature", 20))
        wind = float(data.get("wind", 0))
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid weather values"}), 400

    if temp <= 0:
        risk = "Extreme Cold"
        clothing = "Wear thermal layers, a heavy jacket, gloves and warm footwear."
        safety = "Limit outdoor exposure. Keep yourself warm and seek shelter if needed."

    elif temp <= 5:
        risk = "High Cold Risk"
        clothing = "Wear thermal wear, a heavy jacket, gloves and warm socks."
        safety = "Avoid prolonged outdoor exposure and keep yourself warm."

    elif temp <= 10:
        risk = "Cold"
        clothing = "Wear a warm sweater, jacket and covered footwear."
        safety = "Stay warm, drink fluids and take breaks indoors."

    elif temp <= 20:
        risk = "Cool"
        clothing = "Wear a sweater or light jacket."
        safety = "Carry an extra layer if staying outside for long."

    else:
        risk = "Mild"
        clothing = "Comfortable light clothing should be suitable."
        safety = "Stay hydrated and check local weather conditions."

    if wind > 25:
        safety += " Strong winds can make it feel colder. Wear wind-resistant clothing."

    travel = "Check local weather and road conditions before travelling."

    if temp <= 5 or wind > 40:
        travel = "Use extra caution outdoors. Check visibility, road conditions and local weather alerts before travelling."

    return jsonify({
        "city": city,
        "temperature_c": temp,
        "wind_speed_kmph": wind,
        "cold_risk": risk,
        "clothing": clothing,
        "safety": safety,
        "travel": travel,
        "generated_by": "WinterCare Weather Intelligence API"
    })


if __name__ == "__main__":
    app.run(debug=True)