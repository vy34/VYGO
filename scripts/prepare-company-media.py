"""Download official company logos/covers and prepare bounded JPEG data URLs.

No database writes. SVG logos are rasterized offline with Chrome, then padded
to a square so existing avatar styles do not crop the company name.
"""
import base64
import hashlib
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse
import warnings

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / '.local/ocr-runtime'))
from PIL import Image, ImageChops, ImageOps

CACHE = ROOT / '.local/company-media'
HOSTS = {'www.vinamit.com.vn', 'www.nafoods.com', 'theme.hstatic.net', 'file.hstatic.net'}
CHROME = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
Image.MAX_IMAGE_PIXELS = 25_000_000
warnings.simplefilter('error', Image.DecompressionBombWarning)


def download(url):
    parsed = urlparse(url)
    if parsed.scheme != 'https' or parsed.hostname not in HOSTS:
        raise ValueError('Unexpected public media source')
    with requests.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=30,
                      stream=True, allow_redirects=False) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError('Unexpected redirect')
        result = bytearray()
        for chunk in response.iter_content(65536):
            result.extend(chunk)
            if len(result) > 10 * 1024 * 1024:
                raise ValueError('Source image too large')
        return bytes(result)


def jpeg_url(image, path):
    for quality in (88, 82, 75, 65):
        buffer = BytesIO()
        image.save(buffer, 'JPEG', quality=quality, optimize=True)
        value = 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode('ascii')
        if len(value) <= 500_000:
            path.write_bytes(buffer.getvalue())
            return value
    raise ValueError('Processed image exceeds application limits')


def prepare(entry, kind):
    url = entry[kind + 'Source']
    key = entry['taxId'] + '-' + kind
    raw = CACHE / (key + '.source')
    if not raw.exists():
        raw.write_bytes(download(url))
    source = raw
    if urlparse(url).path.lower().endswith('.svg'):
        html = CACHE / (key + '.html')
        screenshot = CACHE / (key + '-raster.png')
        encoded = base64.b64encode(raw.read_bytes()).decode('ascii')
        html.write_text('<!doctype html><html><head><meta charset="utf-8"><style>'
                        'body{margin:0;background:white;height:100vh;display:grid;place-items:center}'
                        'img{width:460px;max-height:300px;object-fit:contain}</style></head><body>'
                        '<img src="data:image/svg+xml;base64,' + encoded + '"></body></html>', encoding='utf-8')
        subprocess.run([str(CHROME), '--headless', '--disable-gpu', '--no-first-run',
                        '--no-default-browser-check', '--hide-scrollbars', '--force-device-scale-factor=1',
                        '--window-size=512,512', '--virtual-time-budget=1500',
                        '--user-data-dir=' + str(CACHE / 'chrome-rasterizer'),
                        '--screenshot=' + str(screenshot), html.as_uri()],
                       check=True, capture_output=True, timeout=30,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        source = screenshot
    with Image.open(source) as original:
        if original.format not in ('JPEG', 'PNG', 'WEBP') or getattr(original, 'n_frames', 1) != 1:
            raise ValueError('Unsupported company photo')
        original.load()
        rgba = ImageOps.exif_transpose(original).convert('RGBA')
        image = Image.new('RGB', rgba.size, 'white')
        image.paste(rgba, mask=rgba.getchannel('A'))
    if kind == 'logo':
        difference = ImageChops.difference(image, Image.new('RGB', image.size, 'white')).convert('L')
        bounds = difference.point(lambda value: 255 if value > 16 else 0).getbbox()
        if bounds is None:
            raise ValueError('Logo rendered blank')
        image = image.crop(bounds)
        image = ImageOps.contain(image, (280, 260), method=Image.Resampling.LANCZOS)
        square = Image.new('RGB', (320, 320), 'white')
        square.paste(image, ((320 - image.width) // 2, (320 - image.height) // 2))
        image = square
    else:
        image.thumbnail((1400, 1000))
    path = CACHE / (key + '.jpg')
    value = jpeg_url(image, path)
    entry[kind + 'Sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
    entry['avatarDataUrl' if kind == 'logo' else 'coverDataUrl'] = value
    print(key + ': ' + str(image.size) + ', data URL ' + str(len(value)) + ' characters', flush=True)


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    data = json.loads((ROOT / 'VYGO_BE/VYGO_BE/Data/company-media.json').read_text(encoding='utf-8'))
    for company in data['companies']:
        prepare(company, 'logo')
        prepare(company, 'cover')
    (CACHE / 'manifest.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Prepared company media manifest; no database writes.')
