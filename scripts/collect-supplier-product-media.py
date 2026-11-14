"""Collect public product pages for the local supplier catalogue (no login)."""
import concurrent.futures
import json
from pathlib import Path

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.local' / 'supplier-source'
CACHE.mkdir(parents=True, exist_ok=True)
URLS = [
    'https://www.vinamit.com.vn/',
    'https://www.nafoods.com/danh-muc/iqf-fruits-vegetables/',
    'https://www.nafoods.com/shop-2/page/4',
    'https://www.doveco.com.vn/',
]


def collect(pair):
    index, url = pair
    response = requests.get(url, timeout=40)
    response.raise_for_status()
    response.encoding = 'utf-8'
    (CACHE / f'{index}.html').write_text(response.text, encoding='utf-8')
    soup = BeautifulSoup(response.text, 'html.parser')
    links = {a.get('href'): a.get_text(' ', strip=True) for a in soup.select('a[href]')
             if any(part in a.get('href', '') for part in ('san-pham/', '/products/', '/product/'))}
    return {'url': url, 'links': links}


if __name__ == '__main__':
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for result in pool.map(collect, enumerate(URLS)):
            print(json.dumps(result, ensure_ascii=False))
