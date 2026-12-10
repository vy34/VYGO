"""Prepare public product images for the explicit local catalogue import.

No database writes. Preserve source URLs and hashes for review and reproducibility.
Uses the application's existing bounded JPEG decoder.
"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.local' / 'catalog-price-media'
MAX_BYTES = 10 * 1024 * 1024
PAGE_HOSTS = {'www.vinamit.com.vn', 'www.nafoods.com', 'www.doveco.com.vn'}
IMAGE_HOSTS = PAGE_HOSTS | {'vinamit.com.vn', 'product.hstatic.net', 'file.hstatic.net', 'cdn.hstatic.net',
                            'd8um25gjecm9v.cloudfront.net', 'acecookvietnam.vn', 'cafe.net.vn',
                            'cholimexfood.com.vn'}


def download(url, allowed):
    if urlparse(url).scheme != 'https' or urlparse(url).hostname not in allowed:
        raise ValueError('Unexpected public source host: ' + url)
    response = requests.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=35,
                            stream=True, allow_redirects=False)
    # Some public product pages have stale denied CDN cache entries.
    if response.status_code == 403 and urlparse(url).hostname in PAGE_HOSTS:
        response.close()
        response = requests.get(url, params={'v': '20261118'}, headers={'User-Agent': 'Mozilla/5.0'},
                                timeout=35, stream=True, allow_redirects=False)
    with response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError('Unexpected redirect/status: ' + url)
        output = bytearray()
        for chunk in response.iter_content(65536):
            output.extend(chunk)
            if len(output) > MAX_BYTES:
                raise ValueError('Source exceeds download limit')
        return bytes(output)


def collect(item):
    item = dict(item)
    page = item['sourcePage']
    if not page:
        return item  # Existing seller media is retained by the importer.
    key = hashlib.sha256(page.encode()).hexdigest()[:20]
    soup = None
    if item.get('imageSource'):
        image_url = item['imageSource']
    else:
        html_path = CACHE / (key + '.html')
        if not html_path.exists():
            html_path.write_bytes(download(page, PAGE_HOSTS))
        soup = BeautifulSoup(html_path.read_bytes(), 'html.parser')
        title = soup.select_one('h1')
        item['sourceTitle'] = title.get_text(' ', strip=True) if title else ''
        if not item['sourceTitle']:
            raise ValueError('No product title: ' + page)
        image = soup.select_one('meta[property="og:image"]')
        if not image or not image.get('content'):
            raise ValueError('No product photo: ' + page)
        image_url = urljoin(page, image['content']).replace('http://', 'https://', 1)
    item['imageSource'] = image_url
    raw_path = CACHE / (key + '.download')
    jpeg_path = CACHE / (key + '.jpg')
    if not raw_path.exists():
        raw_path.write_bytes(download(image_url, IMAGE_HOSTS))
    subprocess.run([sys.executable, str(ROOT / 'scripts/catalog-image.py'),
                    str(raw_path), str(jpeg_path)], check=True)
    item['imagePath'] = jpeg_path.relative_to(ROOT).as_posix()
    item['imageSha256'] = hashlib.sha256(jpeg_path.read_bytes()).hexdigest()
    amount = soup.select_one('meta[property="product:price:amount"],meta[property="og:price:amount"]') if soup else None
    if amount:
        value = ''.join(c for c in amount['content'] if c.isdigit())
        if value and int(value) > 0:
            item['referencePrice'] = int(value)
            item['priceBasis'] = 'listed'
            item['priceSources'] = [page]
    print(json.dumps({'product': item['name'], 'price': item['referencePrice'],
                      'basis': item['priceBasis'], 'photo': jpeg_path.name}, ensure_ascii=True), flush=True)
    return item


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    data = json.loads((ROOT / 'VYGO_BE/VYGO_BE/Data/supplier-pricing-media.json').read_text(encoding='utf-8'))
    # Publish the manifest only after every product has usable media.
    results = [None] * len(data['products'])
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        pending = {pool.submit(collect, item): index for index, item in enumerate(data['products'])}
        for future in concurrent.futures.as_completed(pending):
            index = pending[future]
            try:
                results[index] = future.result()
            except Exception as error:
                errors.append((data['products'][index]['name'], str(error)))
    if errors:
        for name, error in errors:
            print(json.dumps({'failed': name, 'error': error}, ensure_ascii=True))
        sys.exit(1)
    data['products'] = results
    for item in data['products']:
        listed = item['priceBasis'] == 'listed'
        vi = 'Giá bán lẻ niêm yết trên website doanh nghiệp; cần xác nhận báo giá B2B.' if listed else 'Giá ước tính theo sản phẩm tương đương trên thị trường; không phải báo giá chính thức của seller.'
        en = 'Listed retail reference; confirm a B2B quotation with the seller.' if listed else 'Estimated from comparable market products; this is not an official seller quotation.'
        reviewed = item.get('reviewedOn', data['reviewedOn'])
        item['priceSpecifications'] = [
            {'NameVi': 'Cơ sở giá tham khảo', 'NameEn': 'Reference price basis',
             'ValueVi': vi + ' Cập nhật ' + reviewed + '.',
             'ValueEn': en + ' Reviewed ' + reviewed + '.'}
        ]
        # Estimates without a published comparable price carry no source list.
        if item['priceSources']:
            item['priceSpecifications'].append(
                {'NameVi': 'Nguồn tham khảo giá', 'NameEn': 'Price reference sources',
                 'ValueVi': ' | '.join(item['priceSources']), 'ValueEn': ' | '.join(item['priceSources'])})
    output = CACHE / 'manifest.json'
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Prepared manifest: ' + str(output))
