# ADR-0006 — L1 cần Admin đối chiếu và phê duyệt

Ngày: 11/11/2026. Trạng thái: đã triển khai theo yêu cầu mới của chủ dự án. Thay thế quy tắc tự cấp L1 trong ADR-0004 và các mô tả trước đó.

## Quy tắc

- Seller có thể hoàn tất onboarding ở L0. Upload giấy tờ, OCR và kết quả khớp Cổng Quốc gia không tự cấp L1.
- Gửi giấy tờ pháp lý hợp lệ tạo `VerificationCase` L1 ở trạng thái `Submitted`, không ghi quyết định `System / Approve`, không thay đổi TrustLevel hoặc VerifiedAt.
- Admin dùng màn hình thẩm định hiện có: xem bản gốc, đối chiếu nguồn cấp, xác nhận đúng chủ thể và giấy tờ phù hợp loại hình/còn hiệu lực; ghi lý do và nguồn kiểm tra trước khi duyệt. Chỉ quyết định `Admin / Approve` mới cấp L1 cho hồ sơ mới. Admin không tự duyệt hồ sơ của mình.
- L1 hỗ trợ `Approve`, `RequestChanges`, `Reject`, `Revoke`, kiểm tra ROWVERSION và giữ lịch sử giống L2. Duyệt kiểm tra quyền sở hữu, tệp tồn tại và SHA-256 của bản gốc.
- Khi có chứng nhận, hệ thống tạo hai hồ sơ L1 và L2 riêng. L2 phải có L1 đã được duyệt của đúng chủ thể (tên, MST, địa chỉ, loại hình) và đúng tệp pháp lý, đồng thời giữ toàn bộ yêu cầu đối chiếu nguồn chứng nhận hiện có. Seller mới vẫn ở L0 trong lúc cả hai chờ duyệt; duyệt L1 lên L1, duyệt L2 lên L2.
- Gửi lại cùng giấy tờ/chủ thể đang chờ hoặc đã duyệt không tạo L1 trùng. Thay giấy tờ hoặc gửi lại sau yêu cầu bổ sung tạo snapshot mới; hồ sơ L1 cũ đang chờ/cần bổ sung chuyển `Superseded`. Từ chối/yêu cầu bổ sung không cấp trust. Hồ sơ đã duyệt còn hiệu lực tiếp tục là căn cứ trong khi chờ bộ thay thế, trừ khi thay chủ thể hoặc bị thu hồi theo quy tắc hiện có.
- Thu hồi L1 vô hiệu hóa cả hồ sơ phụ thuộc đang chờ, cần bổ sung hoặc đã duyệt. Nội dung giấy tờ bị thu hồi vẫn bị chặn nộp lại để vượt thu hồi.
- Bố cục, CSS, upload và hiệu ứng OCR giữ nguyên. Chỉ cập nhật nội dung trạng thái và điều kiện của form Admin hiện có.

## Dữ liệu cũ

Không sửa/xóa quyết định đã ghi hoặc tự thu hồi các cấp đã cấp theo chính sách trước. Các quyết định System cũ vẫn hiển thị đúng trong lịch sử. Case mới ghi `PolicyVersion = 2026-11-11-admin-l1`. Không cần thay đổi schema hoặc chạy migration. Việc rà soát/thu hồi các cấp lịch sử là thao tác Admin riêng.

## Kiểm tra

`VYGO.Tests/OnboardingTests.cs` bao phủ L0 khi gửi L1/L2, idempotence, quyền Admin, checklist/nguồn đối chiếu, chống tự duyệt, stale version, từ chối/bổ sung/gửi lại, thay giấy tờ, kiểm tra hash và ràng buộc đúng căn cứ L1 trước khi duyệt L2. `scripts/onboarding-browser-smoke.mjs` kiểm tra màn hình Seller/Admin và kích thước 320/375/768/1440px bằng API giả lập.
