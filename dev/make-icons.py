"""Export the fnOS and web icons from docs/icon-512.png using Pillow."""

from pathlib import Path

from PIL import Image


def main():
    root = Path(__file__).resolve().parents[1]
    with Image.open(root / "docs/icon-512.png") as source:
        icon = source.convert("RGBA")

    outputs = {
        64: ("ICON.PNG", "app/ui/images/icon_64.png", "web/src/shared/favicon.png", "app/www/favicon.png"),
        180: ("web/src/shared/apple-touch-icon.png", "app/www/apple-touch-icon.png"),
        256: ("ICON_256.PNG", "app/ui/images/icon_256.png"),
    }
    for size, paths in outputs.items():
        resized = icon.resize((size, size), Image.Resampling.LANCZOS)
        for path in paths:
            resized.save(root / path, "PNG", optimize=True)


if __name__ == "__main__":
    main()
