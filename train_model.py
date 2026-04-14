"""
Train BOTH Nigerian Tax ML Models:
  1. tax_classifier       — RandomForestClassifier (Employee PAYE exempt/liable)
  2. business_tax_predictor — RandomForestRegressor  (Business total tax liability NGN)

Replicates the exact notebook pipelines and saves models + encoders for the Flask app.
"""
import pandas as pd
import numpy as np
from sklearn.preprocessing import LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import (
    accuracy_score, classification_report, confusion_matrix,
    r2_score, mean_absolute_error, mean_squared_error
)
import joblib
import json
import os

# ============================================================
# Configuration
# ============================================================
DATA_DIR = "data"
MODEL_DIR = "models"

# Model 1 — Employee Tax Classifier
EMPLOYEE_DATA_PATH = os.path.join(DATA_DIR, "nigerian_tax_dataset.csv")
CLASSIFIER_MODEL_PATH = os.path.join(MODEL_DIR, "tax_classifier_model.pk1")
CLASSIFIER_ENCODERS_PATH = os.path.join(MODEL_DIR, "label_encoders.pk1")
CLASSIFIER_METADATA_PATH = os.path.join(MODEL_DIR, "model_metadata.json")

# Model 2 — Business Tax Predictor
BUSINESS_DATA_PATH = os.path.join(DATA_DIR, "nigerian_business_tax_dataset.csv")
BUSINESS_MODEL_PATH = os.path.join(MODEL_DIR, "business_tax_predictor_model.pk1")
BUSINESS_ENCODERS_PATH = os.path.join(MODEL_DIR, "business_label_encoders.pk1")
BUSINESS_METADATA_PATH = os.path.join(MODEL_DIR, "business_model_metadata.json")

# All 37 Nigerian states (36 states + FCT)
ALL_NIGERIAN_STATES = [
    "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa",
    "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo",
    "Ekiti", "Enugu", "Gombe", "Imo", "Jigawa", "Kaduna",
    "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
    "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo",
    "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara",
    "Abuja"
]

os.makedirs(MODEL_DIR, exist_ok=True)


# ============================================================
# MODEL 1 — Employee Tax Classifier (tax_classifier)
# ============================================================
def train_classifier():
    print("=" * 60)
    print("MODEL 1: EMPLOYEE TAX CLASSIFIER")
    print("=" * 60)

    # PHASE 1: Loading Data
    print("\nPHASE 1: Loading Data")
    print("-" * 40)
    df = pd.read_csv(EMPLOYEE_DATA_PATH)
    print(f"Dataset shape: {df.shape}")
    print(f"Columns: {list(df.columns)}")
    print(f"States in data: {sorted(df['State'].unique())}")
    print(f"Employment types: {sorted(df['Employment_Type'].unique())}")
    print(f"Tax Status distribution:\n{df['Tax_Status'].value_counts()}")

    # PHASE 2: Encoding & Training
    print("\nPHASE 2: Encoding & Training")
    print("-" * 40)

    le_employment = LabelEncoder()
    le_state = LabelEncoder()

    all_emp_types = sorted(df['Employment_Type'].unique())
    all_states_in_data = sorted(df['State'].unique())

    le_employment.fit(all_emp_types)
    le_state.fit(all_states_in_data)

    df["Employment_Type"] = le_employment.transform(df["Employment_Type"])
    df["State"] = le_state.transform(df["State"])

    print(f"Employment Type encoding: {dict(zip(le_employment.classes_, le_employment.transform(le_employment.classes_)))}")
    print(f"State encoding: {dict(zip(le_state.classes_, le_state.transform(le_state.classes_)))}")

    x = df.drop("Tax_Status", axis=1)
    y = df["Tax_Status"]

    x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.2, random_state=42)
    print(f"Training samples: {len(x_train)}")
    print(f"Testing samples: {len(x_test)}")

    model = RandomForestClassifier(n_estimators=100, random_state=42)
    model.fit(x_train, y_train)
    print("Model training complete!")

    # PHASE 3: Evaluation
    print("\nPHASE 3: Evaluation")
    print("-" * 40)
    y_pred = model.predict(x_test)
    accuracy = accuracy_score(y_test, y_pred)
    print(f"Model Accuracy: {accuracy * 100:.2f}%")

    report = classification_report(y_test, y_pred, target_names=["Exempt", "Liable"], output_dict=True)
    cm = confusion_matrix(y_test, y_pred)
    print(f"Confusion Matrix:\n{cm}")
    print(f"Classification Report:\n{classification_report(y_test, y_pred, target_names=['Exempt', 'Liable'])}")

    feature_importance = dict(zip(x.columns.tolist(), model.feature_importances_.tolist()))
    print(f"Feature Importance: {feature_importance}")

    # PHASE 4: Save model & encoders
    print("\nPHASE 4: Saving Model & Artifacts")
    print("-" * 40)

    joblib.dump(model, CLASSIFIER_MODEL_PATH)
    print(f"Model saved to: {CLASSIFIER_MODEL_PATH}")

    encoders = {
        "Employment_Type": le_employment,
        "State": le_state
    }
    joblib.dump(encoders, CLASSIFIER_ENCODERS_PATH)
    print(f"Encoders saved to: {CLASSIFIER_ENCODERS_PATH}")

    metadata = {
        "accuracy": accuracy,
        "total_records": len(df),
        "training_samples": len(x_train),
        "testing_samples": len(x_test),
        "features": x.columns.tolist(),
        "feature_importance": feature_importance,
        "confusion_matrix": cm.tolist(),
        "classification_report": report,
        "employment_types": all_emp_types,
        "states_in_training": all_states_in_data,
        "all_nigerian_states": sorted(ALL_NIGERIAN_STATES),
        "exempt_count": int((y == 0).sum()),
        "liable_count": int((y == 1).sum()),
        "test_exempt_count": int((y_test == 0).sum()),
        "test_liable_count": int((y_test == 1).sum()),
    }
    with open(CLASSIFIER_METADATA_PATH, "w") as f:
        json.dump(metadata, f, indent=2)
    print(f"Metadata saved to: {CLASSIFIER_METADATA_PATH}")

    print("\n✅ Employee Tax Classifier training complete!")
    return accuracy


# ============================================================
# MODEL 2 — Business Tax Predictor (business_tax_predictor)
# Replicates notebook: RandomForestRegressor on 600 records
# Target: Total_Tax_Liability_NGN (regression)
# ============================================================
def train_business_predictor():
    print("\n" + "=" * 60)
    print("MODEL 2: BUSINESS TAX PREDICTOR")
    print("=" * 60)

    # PHASE 1: Getting the Data Ready (matches notebook exactly)
    print("\nPHASE 1: Getting the Data Ready")
    print("-" * 40)
    df = pd.read_csv(BUSINESS_DATA_PATH)
    print(f"Dataset shape: {df.shape}")
    print(f"Columns: {list(df.columns)}")
    print(f"Null values:\n{df.isnull().sum()}")

    # Encode categorical features EXACTLY as notebook does
    # The notebook uses separate LabelEncoder() calls with fit_transform
    le_business_type = LabelEncoder()
    le_sector = LabelEncoder()
    le_state = LabelEncoder()

    # Store original values before encoding (for the Flask app form dropdowns)
    all_business_types = sorted(df["Business_Type"].unique().tolist())
    all_sectors = sorted(df["Sector"].unique().tolist())
    all_states = sorted(df["State"].unique().tolist())

    print(f"Business Types: {all_business_types}")
    print(f"Sectors: {all_sectors}")
    print(f"States: {all_states}")

    df["Business_Type"] = le_business_type.fit_transform(df["Business_Type"])
    df["Sector"] = le_sector.fit_transform(df["Sector"])
    df["State"] = le_state.fit_transform(df["State"])

    print(f"Business_Type encoding: {dict(zip(le_business_type.classes_, le_business_type.transform(le_business_type.classes_)))}")
    print(f"Sector encoding: {dict(zip(le_sector.classes_, le_sector.transform(le_sector.classes_)))}")
    print(f"State encoding: {dict(zip(le_state.classes_, le_state.transform(le_state.classes_)))}")

    x = df.drop("Total_Tax_Liability_NGN", axis=1)
    y = df["Total_Tax_Liability_NGN"]

    print(f"Features Shape: {x.shape}")
    print(f"Target Shape: {y.shape}")
    print(f"Feature columns: {x.columns.tolist()}")

    # PHASE 2: Training the Regression Model (matches notebook)
    print("\nPHASE 2: Choosing Algorithm and Training")
    print("-" * 40)

    x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.2, random_state=42)
    print(f"Training samples: {len(x_train)}")
    print(f"Testing samples: {len(x_test)}")

    model = RandomForestRegressor(n_estimators=100, random_state=42)
    model.fit(x_train, y_train)
    print("Model training complete!")

    # PHASE 3: Making Predictions and Evaluating (matches notebook)
    print("\nPHASE 3: Making Predictions and Evaluating")
    print("-" * 40)

    y_pred = model.predict(x_test)

    # Show first 5 predictions
    for i in range(5):
        print(f"Predicted: NGN {y_pred[i]:,.0f} | Actual: NGN {y_test.values[i]:,.0f}")

    r2 = r2_score(y_test, y_pred)
    mae = mean_absolute_error(y_test, y_pred)
    rmse = np.sqrt(mean_squared_error(y_test, y_pred))

    print(f"\nR² Score: {r2:.4f}")
    print(f"Mean Absolute Error: NGN {mae:,.0f}")
    print(f"Root Mean Squared Error: NGN {rmse:,.0f}")

    # Feature importance
    feature_importance = dict(zip(x.columns.tolist(), model.feature_importances_.tolist()))
    print(f"\nFeature Importance: {feature_importance}")

    # PHASE 4: Saving
    print("\nPHASE 4: Saving Model & Artifacts")
    print("-" * 40)

    joblib.dump(model, BUSINESS_MODEL_PATH)
    print(f"Model saved to: {BUSINESS_MODEL_PATH}")

    encoders = {
        "Business_Type": le_business_type,
        "Sector": le_sector,
        "State": le_state
    }
    joblib.dump(encoders, BUSINESS_ENCODERS_PATH)
    print(f"Encoders saved to: {BUSINESS_ENCODERS_PATH}")

    # Compute averages for dashboard
    avg_cit = float(df["CIT_Amount_NGN"].mean())
    avg_dev = float(df["Dev_Levy_NGN"].mean())
    avg_vat = float(df["VAT_Amount_NGN"].mean())

    metadata = {
        "r2_score": r2,
        "mae": mae,
        "rmse": rmse,
        "total_records": len(df),
        "training_samples": len(x_train),
        "testing_samples": len(x_test),
        "features": x.columns.tolist(),
        "feature_importance": feature_importance,
        "business_types": all_business_types,
        "sectors": all_sectors,
        "states_in_training": all_states,
        "all_nigerian_states": sorted(ALL_NIGERIAN_STATES),
        "avg_cit": avg_cit,
        "avg_dev_levy": avg_dev,
        "avg_vat": avg_vat,
        "avg_total_tax": avg_cit + avg_dev + avg_vat,
    }
    with open(BUSINESS_METADATA_PATH, "w") as f:
        json.dump(metadata, f, indent=2)
    print(f"Metadata saved to: {BUSINESS_METADATA_PATH}")

    print("\n✅ Business Tax Predictor training complete!")
    return r2


# ============================================================
# Main
# ============================================================
if __name__ == "__main__":
    print("🚀 TaxNaija — Training Both ML Models\n")

    acc = train_classifier()
    r2 = train_business_predictor()

    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    print(f"  Tax Classifier Accuracy:         {acc * 100:.2f}%")
    print(f"  Business Tax Predictor R² Score:  {r2:.4f}")
    print(f"\n  Models saved in: {MODEL_DIR}/")
    print("  ✅ tax_classifier_model.pk1")
    print("  ✅ label_encoders.pk1")
    print("  ✅ business_tax_predictor_model.pk1")
    print("  ✅ business_label_encoders.pk1")
    print("\n🎉 All training complete!")
