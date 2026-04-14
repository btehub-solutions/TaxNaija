"""
TaxNaija Flask Application
Serves templates and ML prediction API endpoints for both models.
"""
from flask import Flask, render_template, request, jsonify
import joblib
import json
import numpy as np
import pandas as pd
import os

app = Flask(__name__)
app.secret_key = "taxnaija-2026-secret-key"

# ============================================================
# Load ML Models & Metadata on startup
# ============================================================
MODEL_DIR = "models"

# Model 1: Employee Tax Classifier
classifier_model = joblib.load(os.path.join(MODEL_DIR, "tax_classifier_model.pk1"))
classifier_encoders = joblib.load(os.path.join(MODEL_DIR, "label_encoders.pk1"))
with open(os.path.join(MODEL_DIR, "model_metadata.json")) as f:
    classifier_metadata = json.load(f)

# Model 2: Business Tax Predictor
business_model = joblib.load(os.path.join(MODEL_DIR, "business_tax_predictor_model.pk1"))
business_encoders = joblib.load(os.path.join(MODEL_DIR, "business_label_encoders.pk1"))
with open(os.path.join(MODEL_DIR, "business_model_metadata.json")) as f:
    business_metadata = json.load(f)

print("All ML models loaded successfully!")

# ============================================================
# Page Routes
# ============================================================
@app.route("/")
def index():
    return render_template("index.html", active_page="overview")

@app.route("/classify")
def classify():
    return render_template("classify.html", active_page="classify",
                           employment_types=classifier_metadata["employment_types"],
                           states=classifier_metadata["states_in_training"])

@app.route("/business")
def business():
    return render_template("business.html", active_page="business",
                           business_types=business_metadata["business_types"],
                           sectors=business_metadata["sectors"],
                           states=business_metadata["states_in_training"])

@app.route("/dashboard")
def dashboard():
    return render_template("dashboard.html", active_page="dashboard",
                           classifier_meta=classifier_metadata,
                           business_meta=business_metadata)

@app.route("/notebook")
def notebook():
    return render_template("notebook.html", active_page="notebook")

# ============================================================
# API: Employee Tax Classification (Model 1)
# ============================================================
@app.route("/api/classify", methods=["POST"])
def api_classify():
    """
    Predict whether an employee is Tax Exempt (0) or Liable (1).
    Expects JSON: {
      annual_income, employment_type, num_dependants,
      rent_paid, pension_contribution, state
    }
    """
    try:
        data = request.get_json()

        annual_income = float(data.get("annual_income", 0))
        employment_type = data.get("employment_type", "Salaried")
        num_dependants = int(data.get("num_dependants", 0))
        rent_paid = float(data.get("rent_paid", 0))
        pension_contribution = float(data.get("pension_contribution", 0))
        state = data.get("state", "Lagos")

        # Encode categorical features using the saved encoders
        le_emp = classifier_encoders["Employment_Type"]
        le_state = classifier_encoders["State"]

        # Handle unseen states: default to most common state in training
        if state not in le_state.classes_:
            state = "Lagos"
        if employment_type not in le_emp.classes_:
            employment_type = "Salaried"

        emp_encoded = le_emp.transform([employment_type])[0]
        state_encoded = le_state.transform([state])[0]

        features = np.array([[
            annual_income, emp_encoded, num_dependants,
            rent_paid, pension_contribution, state_encoded
        ]])

        prediction = classifier_model.predict(features)[0]
        probabilities = classifier_model.predict_proba(features)[0]

        return jsonify({
            "success": True,
            "prediction": int(prediction),
            "status": "Exempt" if prediction == 0 else "Liable",
            "confidence": float(max(probabilities)) * 100,
            "probabilities": {
                "exempt": float(probabilities[0]) * 100,
                "liable": float(probabilities[1]) * 100
            }
        })

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 400

# ============================================================
# API: Business Tax Prediction (Model 2)
# ============================================================
@app.route("/api/predict-business", methods=["POST"])
def api_predict_business():
    """
    Predict total tax liability for a Nigerian business.
    Expects JSON: {
      annual_turnover, annual_profit, num_employees,
      years_in_operation, capital_allowance, vat_registered,
      business_type, sector, state
    }
    The model also needs CIT, Dev Levy, and VAT amounts as features
    (computed using Nigerian tax rules).
    """
    try:
        data = request.get_json()

        annual_turnover = float(data.get("annual_turnover", 0))
        annual_profit = float(data.get("annual_profit", 0))
        num_employees = int(data.get("num_employees", 0))
        years_in_operation = int(data.get("years_in_operation", 0))
        capital_allowance = float(data.get("capital_allowance", 0))
        vat_registered = int(data.get("vat_registered", 1))
        business_type = data.get("business_type", "Limited Company")
        sector = data.get("sector", "Technology")
        state = data.get("state", "Lagos")

        # Compute tax components using Nigerian Tax Act rules
        # Assessable Profit = Profit - Capital Allowance (Simplified)
        assessable_profit = max(0, annual_profit - capital_allowance)
        
        # CIT = 20-30% of assessable profit (0% if turnover < NGN 25M)
        if annual_turnover < 25000000:
            cit_amount = 0
        elif annual_turnover <= 100000000:
            cit_amount = assessable_profit * 0.20  # Medium: 20%
        else:
            cit_amount = assessable_profit * 0.30  # Large: 30%

        # Education Tax (EDT) = 3% of Assessable Profit (Simplified)
        edt_amount = assessable_profit * 0.03

        # Dev Levy = ~4% of profit (approximation)
        dev_levy = assessable_profit * (cit_amount / assessable_profit * (4/30)) if assessable_profit > 0 and cit_amount > 0 else 0

        # VAT = 7.5% of turnover (only if VAT registered)
        vat_amount = annual_turnover * 0.075 if vat_registered else 0

        # Encode categorical features
        le_btype = business_encoders["Business_Type"]
        le_sector = business_encoders["Sector"]
        le_state = business_encoders["State"]

        # Handle unseen values
        if business_type not in le_btype.classes_:
            business_type = "Limited Company"
        if sector not in le_sector.classes_:
            sector = "Technology"
        if state not in le_state.classes_:
            state = "Lagos"

        btype_encoded = le_btype.transform([business_type])[0]
        sector_encoded = le_sector.transform([sector])[0]
        state_encoded = le_state.transform([state])[0]

        # Build feature array in the EXACT order the model was trained on:
        # Annual_Turnover_NGN, Annual_Profit_NGN, Num_Employees,
        # Years_In_Operation, Capital_Allowance_NGN, VAT_Registered,
        # Business_Type, Sector, State, CIT_Amount_NGN, Dev_Levy_NGN, VAT_Amount_NGN
        features = np.array([[
            annual_turnover, annual_profit, num_employees,
            years_in_operation, capital_allowance, vat_registered,
            btype_encoded, sector_encoded, state_encoded,
            cit_amount, dev_levy, vat_amount
        ]])

        predicted_total = business_model.predict(features)[0]

        return jsonify({
            "success": True,
            "predicted_total_tax": round(float(predicted_total), 2),
            "breakdown": {
                "assessable_profit": round(float(assessable_profit), 2),
                "cit": round(float(cit_amount), 2),
                "edt": round(float(edt_amount), 2),
                "dev_levy": round(float(dev_levy), 2),
                "vat": round(float(vat_amount), 2),
            },
            "model_r2_score": business_metadata["r2_score"]
        })

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 400

# ============================================================
# API: Model Metadata (for Dashboard)
# ============================================================
@app.route("/api/metadata")
def api_metadata():
    return jsonify({
        "classifier": classifier_metadata,
        "business": business_metadata
    })


if __name__ == "__main__":
    app.run(debug=True, port=5000)
