"""Local OCR worker. Original documents never leave this machine."""
import io
import json
import sys
import unicodedata
from pathlib import Path

root = Path(__file__).resolve().parent.parent
runtime = root / '.local' / 'ocr-runtime'
sys.path.insert(0, str(runtime))


def usable_embedded_text(text):
    # Some PDFs draw Vietnamese correctly but map glyphs to unrelated characters.
    # A large text layer alone is not evidence that it can be read reliably.
    letters = [c for c in text if unicodedata.category(c).startswith('L')]
    non_latin = sum('LATIN' not in unicodedata.name(c, '') for c in letters)
    return (len(text) >= 80 and len(letters) >= 30 and '\ufffd' not in text
            and non_latin / len(letters) < 0.03)


def main():
    import pymupdf
    from PIL import Image, ImageOps
    import tesserocr

    source = Path(sys.argv[1])
    limit = 5
    text = []
    with pymupdf.open(str(source)) as document:
        if document.is_encrypted:
            raise ValueError('Encrypted document')
        total = len(document)
        if total > limit:
            raise ValueError('Document exceeds OCR page limit')
        with tesserocr.PyTessBaseAPI(path=str(runtime / 'tessdata'), lang='vie+eng') as api:
            for page in document:
                # Extract embedded PDF text, otherwise OCR the rendered original.
                embedded = page.get_text(sort=True).strip()
                if usable_embedded_text(embedded):
                    text.append(embedded)
                    continue
                scale = min(2.5, 3000 / max(page.rect.width, page.rect.height))
                pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
                with Image.open(io.BytesIO(pixmap.tobytes('png'))) as image:
                    image = ImageOps.grayscale(ImageOps.exif_transpose(image))
                    api.SetImage(image)
                    text.append(api.GetUTF8Text())
    print(json.dumps({'text': '\n\f\n'.join(text)[:60000], 'pages': total}, ensure_ascii=True))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Do not leak document text or local paths into process logs.
        print(json.dumps({'error': 'OCR_UNAVAILABLE' if isinstance(error, ImportError) else 'OCR_FAILED'}))
        sys.exit(1)
