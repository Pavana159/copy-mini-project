"""Manual OCR test script reusing soil_upload helpers."""
from pathlib import Path

from soil_upload import extract_soil_parameters, extract_text_from_image

SAMPLE_IMAGE = Path(__file__).resolve().parent / "uploads" / "sample_soil_card.png"

if not SAMPLE_IMAGE.exists():
    print(f"Sample image not found: {SAMPLE_IMAGE}")
    raise SystemExit(1)

ok, extracted_text = extract_text_from_image(str(SAMPLE_IMAGE))
if not ok:
    print("OCR failed:", extracted_text)
    raise SystemExit(1)

print("\nExtracted Text:")
print("--------------------")
print(extracted_text)

print("\nExtracted Soil Parameters:")
print(extract_soil_parameters(extracted_text))
