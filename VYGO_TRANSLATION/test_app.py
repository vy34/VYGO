"""Fast tests: no model download. Run with: .venv/Scripts/python -m pytest -q"""

from fastapi.testclient import TestClient

import app as service


class FakeTranslator:
    def __init__(self, prefix: str):
        self.prefix = prefix
        self.calls: list[list[str]] = []

    def translate(self, sentences: list[str]) -> list[str]:
        self.calls.append(sentences)
        return [f"{self.prefix}{sentence}" for sentence in sentences]


def client(monkeypatch, api_key: str = "") -> tuple[TestClient, FakeTranslator, FakeTranslator]:
    vi_en, en_vi = FakeTranslator("EN:"), FakeTranslator("VI:")
    monkeypatch.setattr(service, "API_KEY", api_key)
    # Replace model loading so tests stay fast and offline.
    monkeypatch.setattr(service, "Translator", lambda name: vi_en if name == service.MODELS[("vi", "en")] else en_vi)
    return TestClient(service.app), vi_en, en_vi


def test_detects_vietnamese_with_and_without_accents():
    assert service.detect_language("Bạn cần thông tin sản phẩm nào?") == "vi"
    assert service.detect_language("ban can thong tin san pham nao") == "vi"
    assert service.detect_language("Can you send the price for 20 tons?") == "en"
    assert service.detect_language("12/03 - 20.000") == "other"


def test_translates_vietnamese_to_english_sentence_by_sentence_keeping_lines(monkeypatch):
    test_client, vi_en, _ = client(monkeypatch)
    with test_client:
        response = test_client.post("/translate", json={"text": "Xin chào. Giá bao nhiêu?\nCảm ơn bạn!", "target": "en"})
    assert response.status_code == 200
    body = response.json()
    assert body["sourceLanguage"] == "vi"
    assert body["text"] == "EN:Xin chào. EN:Giá bao nhiêu?\nEN:Cảm ơn bạn!"
    assert vi_en.calls == [["Xin chào.", "Giá bao nhiêu?", "Cảm ơn bạn!"]]


def test_returns_text_unchanged_when_already_in_target_language(monkeypatch):
    test_client, vi_en, en_vi = client(monkeypatch)
    with test_client:
        response = test_client.post("/translate", json={"text": "Xin chào", "target": "vi"})
    assert response.json() == {"sourceLanguage": "vi", "text": "Xin chào", "model": "none"}
    assert vi_en.calls == en_vi.calls == []


def test_requires_api_key_when_configured(monkeypatch):
    test_client, _, _ = client(monkeypatch, api_key="secret")
    with test_client:
        assert test_client.post("/translate", json={"text": "hello", "target": "vi"}).status_code == 401
        ok = test_client.post("/translate", json={"text": "hello", "target": "vi"}, headers={"X-Api-Key": "secret"})
    assert ok.status_code == 200
    assert ok.json()["text"] == "VI:hello"


def test_rejects_invalid_requests(monkeypatch):
    test_client, _, _ = client(monkeypatch)
    with test_client:
        assert test_client.post("/translate", json={"text": "hello", "target": "fr"}).status_code == 422
        assert test_client.post("/translate", json={"text": "x" * 3001, "target": "vi"}).status_code == 422
        assert test_client.get("/health").json() == {"status": "ok"}


def test_refuses_unaccented_vietnamese_instead_of_mistranslating(monkeypatch):
    test_client, vi_en, _ = client(monkeypatch)
    with test_client:
        response = test_client.post("/translate", json={"text": "ban can bao nhieu tan", "target": "en"})
        same_language = test_client.post("/translate", json={"text": "ban can bao nhieu tan", "target": "vi"})
    assert response.status_code == 422
    assert response.json() == {"detail": "UNACCENTED_VIETNAMESE"}
    assert same_language.json()["text"] == "ban can bao nhieu tan"
    assert vi_en.calls == []
