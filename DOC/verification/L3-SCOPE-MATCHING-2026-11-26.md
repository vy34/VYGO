# L3 theo phạm vi, thời hạn và matching — 26/11/2026

Quyết định: [ADR-0011](../decisions/ADR-0011-l3-expiry-and-matching.md).

## Đã triển khai

- Huy hiệu L3 tổng hợp, số phạm vi còn hiệu lực, báo cáo chi tiết theo nhóm hàng/quốc gia và thời hạn riêng. Báo cáo công khai giữ lịch sử phạm vi hết hiệu lực, bị thay thế hoặc thu hồi, tách khỏi kết quả đang có hiệu lực.
- Cấp mới tối đa 12 tháng, không vượt căn cứ L1/L2; xử lý nhất quán thời điểm hết hạn. Không sửa grant/snapshot lịch sử.
- Buyer lưu lựa chọn `requireVerifiedL3Scope` trong onboarding, mặc định false cho hồ sơ cũ; có thể ghi đè tại trang matching. Bộ lọc được áp dụng tại server trước phân trang/giới hạn gói.
- Ưu tiên L3 khớp nhóm hàng và điểm đến, sau đó cùng nhóm hàng tại thị trường khác; giải thích lý do và cảnh báo phạm vi chưa xác nhận. Không nhận điểm phạm vi L3 cho nhóm hàng khác. Thông tin độ phù hợp hiển thị cả ở gói Free.
- Nhắc gia hạn trong ứng dụng tại các giai đoạn còn 60/30 ngày, ghi mốc vào L3Events để chống lặp; thông báo dẫn đến trang xác minh Seller. Worker hiện có xử lý nhắc nền khi `L3:ExpiryWorkerEnabled=true`; mở danh sách L3 cũng kiểm tra mốc nhắc cho chính Seller.
- Cập nhật hướng dẫn PDF VI/EN.

## Kiểm chứng

- `dotnet test VYGO_BE/VYGO.Tests --no-restore -c L3 -m:1 -p:UseSharedCompilation=false --filter "FullyQualifiedName~L3|FullyQualifiedName~TradeTests|FullyQualifiedName~SupplierTests|FullyQualifiedName~OnboardingTests"`: **128/128 đạt**, không skip. Đây là bộ hồi quy liên quan, không phải toàn bộ backend.
- Các test mới/mở rộng kiểm tra lựa chọn mặc định và lọc chặt, xếp phạm vi khớp trước thị trường khác, giới hạn policy không vượt 12 tháng dù cấu hình 24, nhắc đúng mốc không trùng, và phạm vi hết hạn chỉ còn trong lịch sử công khai. Các test nhiều phạm vi/gia hạn/thu hồi riêng tiếp tục đạt.
- `npm run build`: đạt.
- `npm run lint`: exit 0; repository còn cảnh báo React, gồm các effect lấy dữ liệu hiện có.
- `node scripts/l3-browser-smoke.mjs`: đạt Seller nộp → reviewer → approver, retry giữ request key, ẩn bằng chứng nội bộ, lọc matching mặc định/chặt và kiểm tra nội dung tiếng Việt. VI/EN tại **320/390/1440px**, không tràn ngang. Ảnh `.local/l3-{vi,en}-{width}.png` và `.local/l3-matching-{vi,en}-{width}.png`.
- `node scripts/generate-l3-guide.mjs`: tạo thành công hai PDF trong `VYGO_FE/public/guides`.

Browser smoke dùng API giả lập. Backend tests dùng SQL test và storage/scanner giả lập. Không coi đây là kiểm chứng cấp L3 production hoặc browser E2E nối API thật.

## Cách sử dụng

- Buyer → chỉnh sửa nhu cầu → tiêu chí nhà cung cấp: lưu lựa chọn lọc chặt mặc định.
- Buyer → nhà cung cấp phù hợp: bật/tắt lọc chặt cho lần tìm hiện tại.
- Hồ sơ nhà cung cấp → căn cứ xác minh: xem các phạm vi và lịch sử.
- Seller → xác minh: tạo phạm vi mới hoặc bản gia hạn cho phạm vi cũ.

Không cần migration. Khởi động lại backend để nạp thay đổi; worker nhắc nền cần cấu hình nêu trên. Không bật policy cấp thật, sửa quyền Admin hay can thiệp phiên backend đang debug trong lượt lập trình này.
