# Theme dùng chung

Nguồn duy nhất cho font, cỡ chữ, độ đậm và màu giao diện là `VYGO_FE/src/shared/styles/theme.css`, được nạp một lần từ `src/main.tsx`. File này thay thế `palette.css` và gom cả khai báo font Lora trước đây ở `editorial-type.css`.

Các stylesheet của overview, onboarding, đăng nhập/đăng ký, danh bạ, hồ sơ, workspace và trang thông báo dùng các biến này; CSS của từng thành phần giữ bố cục và khoảng cách riêng.

## Cách chỉnh

| Nhóm | Biến chính | Mặc định |
| --- | --- | --- |
| Font | `--vygo-font-sans`, `--vygo-font-serif` | Sans cho nội dung, Lora cho điểm nhấn |
| Chữ phụ | `--vygo-text-xs`, `--vygo-text-sm` | 12px, 13px |
| Nội dung | `--vygo-text-md`, `--vygo-text-base` | 14px, 15px |
| Ô nhập | `--vygo-text-input` | 16px |
| Hero | `--vygo-title-hero` | 36–48px desktop, 32px mobile |
| Tiêu đề section overview | `--vygo-title-section` | 26–36px desktop, 26px mobile |
| Tiêu đề trang | `--vygo-title-page` | 24–32px |
| Tiêu đề nội dung | `--vygo-title-card`, `--vygo-title-aside` | Theo breakpoint trong theme |
| Màu chính | `--vygo-brand`, `--vygo-brand-hover`, `--vygo-accent` | Xanh VYGO |
| Điểm nhấn vàng | `--vygo-yellow`, `--vygo-yellow-hover`, `--vygo-yellow-soft`, `--vygo-yellow-line`, `--vygo-yellow-ink` | Vàng ấm, dùng tiết chế ở logo và chi tiết nhỏ |
| Biểu tượng logo | `--vygo-logo-symbol-bg`, `--vygo-logo-symbol-color` | Nền xanh, chữ V vàng |
| Chữ | `--vygo-ink`, `--vygo-muted`, `--vygo-subtle` | Các mức tương phản cho nội dung |
| Nền/viền | `--vygo-canvas`, `--vygo-paper`, `--vygo-soft`, `--vygo-tint`, `--vygo-line` | Trắng và sage |
| Trạng thái | `--vygo-success`, `--vygo-error-*`, `--vygo-warning-*` | Thành công, lỗi, cảnh báo |
| Footer | `--vygo-footer-*`, `--vygo-gold*` | Xanh đậm, vàng nhạt |

Cỡ chữ dùng `rem`; các số px trong bảng tương ứng thiết lập trình duyệt mặc định 16px. Root giảm từ 112.5% xuống 100% và vẫn tôn trọng cỡ chữ người dùng đặt trong trình duyệt. Hero overview tối đa 48px, tiêu đề section tối đa 36px; đây là mức tăng nhẹ từ 44px/32px theo yêu cầu chỉnh tiêu đề. Chữ nội dung giữ nguyên; chữ UI phụ có mức tối thiểu 12px, ô nhập mobile dùng 16px.

Ví dụ trong CSS của thành phần:

```css
.example {
  color: var(--vygo-ink);
  background: var(--vygo-paper);
  border: 1px solid var(--vygo-line);
  font-size: var(--vygo-text-md);
}
```

Khi đổi nhận diện, sửa giá trị trong `theme.css`. Không khai báo lại cỡ chữ hoặc mã màu trong CSS thành phần. Màu của hình minh họa SVG và quốc kỳ thuộc nội dung hình ảnh.

Logo header dùng chữ V vàng trên nền xanh ở các trang, bao gồm onboarding; chữ VYGO giữ xanh đậm. Overview chỉ thêm vàng ở gạch trang trí nhỏ dưới hero và trước nhãn section. Nút chính, nhãn, lựa chọn giải pháp, bước quy trình và các điều khiển dùng xanh; footer giữ bảng màu xanh đậm/vàng nhạt đã có.

## Kiểm tra

- `npm run build`: thành công.
- Kiểm tra nguồn: 14 stylesheet thành phần dùng biến cho toàn bộ `font-size` và mã màu CSS.
- `.local/system-emphasis-smoke.mjs`: overview, login, register, danh bạ/chi tiết, Buyer/Seller/Admin workspace, hồ sơ Seller và trang thông báo; Việt/Anh ở 1440, 1024, 768, 375, 320px. Root 16px, không tràn ngang, không có exception JavaScript chưa xử lý.
- Sau khi tăng nhẹ tiêu đề, `.local/overview-heading-smoke.mjs` kiểm tra riêng overview ở 1920, 1440, 1024, 768, 375, 320px, cả Việt/Anh: hero không vượt 48px và các tiêu đề section không bị cắt/tràn.
- `.local/buyer-onboarding-smoke.mjs`: luồng 4 bước và lưu/khôi phục bản nháp tiếp tục hoạt động; ảnh desktop/mobile không tràn ngang.
- Ảnh mới: `.local/shared-theme-overview-{1440,375}.png`, `.local/shared-theme-login-{1440,375}.png`, `.local/shared-theme-register-{1440,375}.png`.

Kiểm tra trình duyệt dùng API giả lập và không sửa dữ liệu SQL.
