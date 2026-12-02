"""VYGO translation service: Vietnamese <-> English with Helsinki-NLP OPUS-MT (MarianMT).

Runs locally or in a container (Docker, Hugging Face Spaces). The VYGO backend calls POST /translate.
Models are free, run on CPU and are licensed CC-BY 4.0 (attribution: Helsinki-NLP, Tatoeba/OPUS-MT).

Environment:
  TRANSLATION_API_KEY  optional shared secret; when set, requests must send it in the X-Api-Key header
  MODEL_VI_EN          default Helsinki-NLP/opus-mt-vi-en
  MODEL_EN_VI          default Helsinki-NLP/opus-mt-en-vi
  PORT                 default 8085 (Hugging Face Spaces uses 7860)
"""

from __future__ import annotations

import hmac
import os
import re
import threading
from contextlib import asynccontextmanager

import torch
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from transformers import MarianMTModel, MarianTokenizer

MODELS = {
    ("vi", "en"): os.environ.get("MODEL_VI_EN", "Helsinki-NLP/opus-mt-vi-en"),
    ("en", "vi"): os.environ.get("MODEL_EN_VI", "Helsinki-NLP/opus-mt-en-vi"),
}
API_KEY = os.environ.get("TRANSLATION_API_KEY", "")
MAX_CHARS = 3000

# Letters that only occur in Vietnamese (with diacritics). Any of them means the text is Vietnamese.
VIETNAMESE_LETTERS = re.compile(
    "[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]", re.IGNORECASE
)
# Common Vietnamese words typed without accents ("ban can hang gi") that are not English words.
UNACCENTED_VIETNAMESE = {
    "toi", "ban", "cua", "khong", "duoc", "va", "la", "nhe", "anh", "chi", "em", "gia", "hang", "mua",
    "giao", "bao", "nhieu", "thanh", "toan", "cam", "xin", "chao", "muon", "roi", "chua", "nay", "cho",
    "voi", "thi", "se", "dang", "tan", "nhu", "nao", "minh", "oi", "vay", "nhung", "lam", "gui",
    "hop", "dong", "coc", "tien", "ngay", "thang", "nam", "sau", "truoc", "khi", "neu", "ca",
    "phe", "gao", "tieu", "dieu", "hat", "san", "pham", "cong", "ty", "khach", "nhan", "ah",
}
# Sentence boundaries; MarianMT handles at most 512 tokens per input, so long messages are translated per sentence.
SENTENCE_END = re.compile(r"(?<=[.!?…])\s+")


def detect_language(text: str) -> str:
    if VIETNAMESE_LETTERS.search(text):
        return "vi"
    words = re.findall(r"[a-z]+", text.lower())
    if not words:
        return "other"
    vietnamese = sum(word in UNACCENTED_VIETNAMESE for word in words)
    return "vi" if vietnamese / len(words) >= 0.4 else "en"


class Translator:
    def __init__(self, name: str):
        self.tokenizer = MarianTokenizer.from_pretrained(name)
        self.model = MarianMTModel.from_pretrained(name).eval()
        # One generation at a time per model keeps CPU use predictable on small servers.
        self.lock = threading.Lock()

    def translate(self, sentences: list[str]) -> list[str]:
        with self.lock, torch.inference_mode():
            batch = self.tokenizer(sentences, return_tensors="pt", padding=True, truncation=True, max_length=512)
            output = self.model.generate(**batch, num_beams=4, max_new_tokens=512)
            return self.tokenizer.batch_decode(output, skip_special_tokens=True)


translators: dict[tuple[str, str], Translator] = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    for pair, name in MODELS.items():
        translators[pair] = Translator(name)
    yield


app = FastAPI(title="VYGO translation", lifespan=lifespan)


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    target: str = Field(pattern="^(vi|en)$")


class TranslateResponse(BaseModel):
    sourceLanguage: str
    text: str
    model: str


def translate_text(text: str, source: str, target: str) -> str:
    translator = translators[(source, target)]
    # Keep line breaks: translate each non-empty line, sentence by sentence, in one batch.
    lines = text.splitlines()
    pieces: list[tuple[int, str]] = []
    for index, line in enumerate(lines):
        pieces.extend((index, sentence) for sentence in SENTENCE_END.split(line.strip()) if sentence)
    if not pieces:
        return text
    translated = translator.translate([sentence for _, sentence in pieces])
    result: list[list[str]] = [[] for _ in lines]
    for (index, _), sentence in zip(pieces, translated):
        result[index].append(sentence.strip())
    return "\n".join(" ".join(parts) for parts in result)


@app.get("/health")
def health() -> dict:
    return {"status": "ok" if len(translators) == len(MODELS) else "loading"}


@app.post("/translate", response_model=TranslateResponse)
def translate(request: TranslateRequest, x_api_key: str = Header(default="")) -> TranslateResponse:
    if API_KEY and not hmac.compare_digest(x_api_key.encode(), API_KEY.encode()):
        raise HTTPException(status_code=401, detail="invalid api key")
    text = request.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="empty text")
    source = detect_language(text)
    if source == "vi" and source != request.target and not VIETNAMESE_LETTERS.search(text):
        # OPUS-MT is trained on accented Vietnamese; unaccented input produces unrelated English, so refuse clearly.
        raise HTTPException(status_code=422, detail="UNACCENTED_VIETNAMESE")
    if source == request.target or source == "other":
        # Already in the target language (or no letters to translate): return it unchanged.
        return TranslateResponse(sourceLanguage=source, text=text, model="none")
    return TranslateResponse(
        sourceLanguage=source,
        text=translate_text(text, source, request.target),
        model=MODELS[(source, request.target)],
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8085")))
