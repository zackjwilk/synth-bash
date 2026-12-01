import json
import re
from pathlib import Path
from PIL import Image

BASE_DIR = Path(__file__).parent
ASSETS_DIR = BASE_DIR / "assets"
TARGET_FOLDERS = ["eyes", "hair", "mouths", "noses"]
OUTPUT_FILE = BASE_DIR / "pixel_data.js"

# brightness threshold (0 = pure black, 255 = pure white)
BLACK_MAX = 85
ALPHA_MIN = 128  # ignore transparent pixels


def sanitize_js_name(filename: str) -> str:
  """Make sure the filename is a valid JavaScript variable name."""
  name = re.sub(r"[^a-zA-Z0-9_$]", "_", filename)
  if name and name[0].isdigit():
    name = "_" + name
  return name


def process_image(image_path: Path) -> list:
  black_coords = []

  # convert to LA (luminance + alpha) to handle grayscale and transparency
  with Image.open(image_path).convert("LA") as img:
    width, height = img.size
    pixels = img.load()

    for y in range(height):
      for x in range(width):
        luminance, alpha = pixels[x, y]

        if alpha < ALPHA_MIN:
          continue

        if luminance <= BLACK_MAX:
          black_coords.append([x, y])

  return black_coords

def main():
  js_lines = []

  for folder_name in TARGET_FOLDERS:
    folder_path = ASSETS_DIR / folder_name
    if not folder_path.exists():
      print(f"Skipping missing folder: {folder_path}")
      continue

    for file_path in sorted(folder_path.iterdir()):
      if file_path.is_file() and file_path.suffix.lower() == ".png":
        var_name = sanitize_js_name(file_path.stem)
        pixel_array = process_image(file_path)

        js_array_str = json.dumps(pixel_array, separators=(",", ":"))
        js_lines.append(f"const {var_name} = {js_array_str};")

  output_text = "\n\n".join(js_lines) + "\n"

  # write to js file
  OUTPUT_FILE.write_text(output_text, encoding="utf-8")
  print(f"Processed {len(js_lines)} PNG files into {OUTPUT_FILE.name}")

if __name__ == "__main__":
  main()