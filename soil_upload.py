# FarmShift AI
# Module 5 - Soil Health Card Upload & Module 6 - OCR Extraction
import os
import re
import shutil
import uuid

import pytesseract
from PIL import Image, ImageEnhance, ImageOps, UnidentifiedImageError
from werkzeug.utils import secure_filename

# Use the configured executable, then PATH, then the common Windows location.
_tesseract = os.environ.get("TESSERACT_CMD") or shutil.which("tesseract")
if not _tesseract:
    _default_windows_path = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if os.path.exists(_default_windows_path):
        _tesseract = _default_windows_path
if _tesseract:
    pytesseract.pytesseract.tesseract_cmd = _tesseract

# Allowed image formats
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg"}
ALLOWED_PIL_FORMATS = {"PNG", "JPEG"}

# Maximum file size: 5 MB
MAX_FILE_SIZE = 5 * 1024 * 1024


def validate_soil_image(file):
    """Validate uploaded Soil Health Card image extension, size, and content."""
    if not file or not file.filename:
        return False, "Please select an image."

    filename = secure_filename(file.filename)
    if "." not in filename:
        return False, "Invalid file format."

    extension = filename.rsplit(".", 1)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        return False, "Only JPG, JPEG and PNG images are allowed."

    file.seek(0, os.SEEK_END)
    file_size = file.tell()
    file.seek(0)

    if file_size == 0:
        return False, "Uploaded image is empty."
    if file_size > MAX_FILE_SIZE:
        return False, "Image size must be less than 5 MB."

    # Verify the bytes actually represent a valid PNG/JPEG image.
    try:
        with Image.open(file) as img:
            img_format = (img.format or "").upper()
            img.verify()
        if img_format not in ALLOWED_PIL_FORMATS:
            return False, "Only valid JPG, JPEG and PNG images are allowed."
    except (UnidentifiedImageError, OSError, ValueError):
        return False, "Uploaded file is not a valid image."
    finally:
        file.seek(0)

    # Return a unique safe filename to prevent collisions/overwrites.
    unique_name = f"{uuid.uuid4().hex}.{extension}"
    return True, unique_name


def extract_text_from_image(image_path):
    """Preprocess image and extract text using Tesseract OCR."""
    try:
        with Image.open(image_path) as raw_image:
            image = ImageOps.grayscale(raw_image)
            image = ImageEnhance.Contrast(image).enhance(2)
            extracted_text = pytesseract.image_to_string(image, config="--psm 6")
        return True, extracted_text
    except Exception as error:
        return False, str(error)


def extract_soil_parameters(extracted_text):
    """Extract Nitrogen (N), Phosphorus (P), Potassium (K) and Soil pH via regex."""
    nitrogen = re.search(
        r"\bNitrogen\b[^\d\r\n]{0,30}(\d+(?:\.\d+)?)",
        extracted_text,
        re.IGNORECASE,
    )
    phosphorus = re.search(
        r"\bPhosphorus\b[^\d\r\n]{0,30}(\d+(?:\.\d+)?)",
        extracted_text,
        re.IGNORECASE,
    )
    potassium = re.search(
        r"\bPotassium\b[^\d\r\n]{0,30}(\d+(?:\.\d+)?)",
        extracted_text,
        re.IGNORECASE,
    )
    ph = re.search(
        r"\b(?:Soil\s*)?pH\b[^\d\r\n]{0,15}(\d+(?:\.\d+)?)",
        extracted_text,
        re.IGNORECASE,
    )

    return {
        "nitrogen": float(nitrogen.group(1)) if nitrogen else None,
        "phosphorus": float(phosphorus.group(1)) if phosphorus else None,
        "potassium": float(potassium.group(1)) if potassium else None,
        "ph": float(ph.group(1)) if ph else None,
    }
