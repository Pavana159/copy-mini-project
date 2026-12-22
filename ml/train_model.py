"""Train and save FarmShift AI crop classifier."""
from pathlib import Path
import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import train_test_split

BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "dataset" / "Crop_recommendation.csv"
MODEL_PATH = BASE_DIR / "crop_model.pkl"
FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]

def main():
    if not DATASET_PATH.exists():
        raise FileNotFoundError(f"Training CSV not found: {DATASET_PATH}")
    df = pd.read_csv(DATASET_PATH)
    required = FEATURES + ["label"]
    missing = [column for column in required if column not in df.columns]
    if missing:
        raise ValueError(f"Dataset is missing columns: {missing}")
    df = df[required].dropna()
    X, y = df[FEATURES], df["label"].astype(str)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    model = RandomForestClassifier(
        n_estimators=300, random_state=42, n_jobs=-1,
        min_samples_leaf=1
    )
    print("Training Random Forest...")
    model.fit(X_train, y_train)
    predictions = model.predict(X_test)
    print(f"Hold-out accuracy: {accuracy_score(y_test, predictions) * 100:.2f}%")
    print(classification_report(y_test, predictions))
    joblib.dump(model, MODEL_PATH)
    print(f"Saved model: {MODEL_PATH}")

if __name__ == "__main__":
    main()
