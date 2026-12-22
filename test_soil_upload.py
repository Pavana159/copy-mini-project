"""Test Soil Health Card upload image validation."""
from io import BytesIO
from PIL import Image
from werkzeug.datastructures import FileStorage

from soil_upload import validate_soil_image


def make_png_bytes():
    buf = BytesIO()
    Image.new("RGB", (32, 32), color="white").save(buf, format="PNG")
    buf.seek(0)
    return buf


# 1. Valid PNG image should pass
valid_image = FileStorage(stream=make_png_bytes(), filename="soil_card.png")
status, result = validate_soil_image(valid_image)
print("VALID IMAGE:", status, result)
assert status is True and result.endswith(".png")

# 2. Fake bytes disguised as JPG should be rejected
fake_image = FileStorage(stream=BytesIO(b"Sample soil health card image"), filename="soil_card.jpg")
fake_status, fake_result = validate_soil_image(fake_image)
print("FAKE IMAGE REJECTED:", fake_status, fake_result)
assert fake_status is False

print("IMAGE VALIDATION CHECKS PASSED!")
