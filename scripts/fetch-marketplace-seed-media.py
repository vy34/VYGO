"""Download product photos for the local marketplace seed.

Reads VYGO_BE/VYGO_BE/Data/marketplace-seed/marketplace-seed.json, downloads every
product's `imageSource` (the photo published on the company's own product page),
normalises it to a bounded JPEG and records `imagePath` + `imageSha256` back into
the JSON. No database writes. Re-running skips photos that already exist.

    python scripts/fetch-marketplace-seed-media.py
"""
import concurrent.futures
import hashlib
import io
import json
import sys
import warnings
from pathlib import Path
from urllib.parse import urlparse

import requests
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SEED_DIR = ROOT / 'VYGO_BE' / 'VYGO_BE' / 'Data' / 'marketplace-seed'
SEED = SEED_DIR / 'marketplace-seed.json'
MEDIA = SEED_DIR / 'media'
MAX_BYTES = 12 * 1024 * 1024
HEADERS = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'}

Image.MAX_IMAGE_PIXELS = 40_000_000
warnings.simplefilter('error', Image.DecompressionBombWarning)


def download(url):
    if urlparse(url).scheme not in ('https', 'http'):
        raise ValueError('Unexpected scheme: ' + url)
    with requests.get(url, headers=HEADERS, timeout=40, stream=True) as response:
        response.raise_for_status()
        data = bytearray()
        for chunk in response.iter_content(65536):
            data.extend(chunk)
            if len(data) > MAX_BYTES:
                raise ValueError('Photo exceeds download limit')
        return bytes(data)


def normalise(raw):
    with Image.open(io.BytesIO(raw)) as image:
        if image.format not in ('JPEG', 'PNG', 'WEBP', 'GIF'):
            raise ValueError('Unsupported photo format ' + str(image.format))
        image.load()
        image = ImageOps.exif_transpose(image)
        image.thumbnail((900, 900))
        rgba = image.convert('RGBA')
        clean = Image.new('RGB', image.size, 'white')
        clean.paste(rgba, mask=rgba.getchannel('A'))
        output = io.BytesIO()
        clean.save(output, 'JPEG', quality=82, optimize=True)
        return output.getvalue()


def fetch(job):
    seller, index, product = job
    target = MEDIA / f"{seller['taxId']}-{index + 1:02d}.jpg"
    if not target.exists():
        target.write_bytes(normalise(download(product['imageSource'])))
    product['imagePath'] = target.relative_to(SEED_DIR).as_posix()
    product['imageSha256'] = hashlib.sha256(target.read_bytes()).hexdigest()
    return product['name']


def main():
    MEDIA.mkdir(parents=True, exist_ok=True)
    data = json.loads(SEED.read_text(encoding='utf-8'))
    jobs = [(s, i, p) for s in data['sellers'] for i, p in enumerate(s['products'])]
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(fetch, job): job for job in jobs}
        for future in concurrent.futures.as_completed(futures):
            _, _, product = futures[future]
            try:
                future.result()
            except Exception as error:  # report every failure, write nothing partial
                errors.append(f"{product['name']}: {error}")
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        sys.exit(1)
    SEED.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{len(jobs)} product photos ready in {MEDIA}')


if __name__ == '__main__':
    main()
