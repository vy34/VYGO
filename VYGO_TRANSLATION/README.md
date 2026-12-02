# VYGO translation service

Dịch tin nhắn Việt ↔ Anh **miễn phí, chạy trên máy hoặc máy chủ của bạn**, dùng model đã train sẵn
[Helsinki-NLP OPUS-MT](https://huggingface.co/Helsinki-NLP) (`opus-mt-vi-en`, `opus-mt-en-vi`).
Không cần API key của bên thứ ba, không cần thẻ thanh toán. Giấy phép model: CC-BY 4.0 (ghi nguồn Helsinki-NLP).

Backend VYGO gọi service này khi chưa cấu hình Claude (xem `Assistant:TranslationProvider`): dịch tin nhắn khi người dùng bấm
"Xem bản dịch", và dịch ngầm tên/mô tả sản phẩm, nội dung gian hàng sang tiếng Anh ngay sau khi người bán lưu
(`Assistant:PretranslateContent`, mặc định bật). Bản dịch được lưu vào DB nên trang không phải chờ service này.

## Chạy trên máy (Windows)

Từ thư mục `E:\VYGO\VYGO_TRANSLATION`:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python app.py
```

Lần chạy đầu tải hai model (~600 MB) vào bộ nhớ đệm của Hugging Face; các lần sau khởi động trong vài giây.
Service lắng nghe `http://127.0.0.1:8085`. Kiểm tra: mở `http://127.0.0.1:8085/health` thấy `{"status":"ok"}`.

Cấu hình backend (một lần), rồi khởi động lại API:

```powershell
dotnet user-secrets set 'Assistant:OpusMt:Url' 'http://127.0.0.1:8085' --project .\VYGO_BE\VYGO_BE
```

## Chạy bằng Docker

```powershell
docker build -t vygo-translation .\VYGO_TRANSLATION
docker run -d --name vygo-translation -p 8085:7860 vygo-translation
```

Image đã chứa sẵn model nên khởi động không cần mạng.

## Đưa lên mạng

- **VPS (từ 2 GB RAM)**: chạy container như trên, đặt `TRANSLATION_API_KEY` và đưa sau HTTPS (reverse proxy).
- **Hugging Face Spaces (gói CPU miễn phí)**: tạo Space loại *Docker*, tải lên `Dockerfile`, `app.py`,
  `requirements.txt`. Trong *Settings → Variables and secrets* thêm secret `TRANSLATION_API_KEY`.
  Space "ngủ" khi lâu không dùng: lần gọi đầu sau đó chậm khoảng 30 giây; trong lúc đó VYGO báo dịch tạm thời
  không khả dụng, chat vẫn chạy bình thường. Nội dung tin nhắn được gửi tới máy chủ của Hugging Face.

Backend khi dùng service trên mạng:

```powershell
dotnet user-secrets set 'Assistant:OpusMt:Url' 'https://<ten-space>.hf.space' --project .\VYGO_BE\VYGO_BE
dotnet user-secrets set 'Assistant:OpusMt:ApiKey' '<cung-gia-tri-TRANSLATION_API_KEY>' --project .\VYGO_BE\VYGO_BE
```

## API

`POST /translate` với `{"text": "...", "target": "vi" | "en"}` (tối đa 3.000 ký tự) →
`{"sourceLanguage": "vi" | "en" | "other", "text": "...", "model": "..."}`.
Ngôn ngữ gốc được nhận diện tự động (cả tiếng Việt không dấu thông dụng). Nếu tin đã đúng ngôn ngữ đích thì trả nguyên văn.

## Giới hạn

- Chất lượng tốt cho câu ngắn, thông dụng; câu dài, nhiều thuật ngữ có thể dịch sai. Giao diện ghi rõ "Bản dịch tự động".
- Tiếng Việt không dấu được nhận diện bằng danh sách từ thông dụng, nên câu quá ngắn có thể bị nhận nhầm.

## Kiểm thử

```powershell
.\.venv\Scripts\python -m pytest -q
```
