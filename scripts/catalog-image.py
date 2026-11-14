"""Decode product photos into bounded JPEGs; never publish private originals."""
import sys
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / '.local' / 'ocr-runtime'))


def main():
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 25_000_000
    warnings.simplefilter('error', Image.DecompressionBombWarning)
    with Image.open(sys.argv[1]) as image:
        if image.format not in ('JPEG', 'PNG', 'WEBP') or getattr(image, 'n_frames', 1) != 1:
            raise ValueError('Unsupported photo')
        if image.width * image.height > 25_000_000 or min(image.size) < 1:
            raise ValueError('Invalid dimensions')
        image.load()
        image = ImageOps.exif_transpose(image)
        image.thumbnail((1600, 1600))
        rgba = image.convert('RGBA')
        clean = Image.new('RGB', image.size, 'white')
        clean.paste(rgba, mask=rgba.getchannel('A'))
        clean.save(sys.argv[2], 'JPEG', quality=85, optimize=True)


if __name__ == '__main__':
    try:
        main()
    except ImportError:
        sys.exit(2)
    except Exception:
        sys.exit(1)
