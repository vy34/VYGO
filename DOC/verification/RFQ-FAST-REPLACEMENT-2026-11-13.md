# Thay RFQ cũ bằng luồng chứng từ theo FAST

Ngày: 13/11/2026. Căn cứ: yêu cầu thay toàn bộ RFQ cũ, [đặc tả nghiệp vụ mục 5](../design/FAST-SALES-02-BUSINESS.md) và [đặc tả FE UI-00](../design/FAST-SALES-03-FRONTEND.md).

Các bước sau RFQ đã được bổ sung tiếp: xem [luồng vận hành hiện hành](../design/FAST-SALES-05-IMPLEMENTED-FLOW.md) và [kiểm chứng đợt hoàn thiện](SALES-COMPLETION-2026-11-13.md).

## Luồng hiện hành

```text
Buyer lập phiếu → Lưu nháp → Kiểm tra và gửi
  → Seller nhận yêu cầu → Lập giấy báo giá
  → Duyệt nội bộ → Phát hành → Buyer chấp nhận
  → Đơn hàng / Hợp đồng → Giao nhận theo chứng từ thương mại
```

RFQ là chứng từ yêu cầu của Buyer, Giấy báo giá là chứng từ chào bán của Seller. Hai chứng từ dùng cùng ngôn ngữ giao diện FAST nhưng giữ đúng chủ thể và mục đích. Phản hồi RFQ không tự trở thành báo giá hoặc đơn hàng.

## Phần đã thay

| Phần | Hành vi hiện tại |
| --- | --- |
| Danh sách RFQ | Sổ bảng, số phiếu, ngày, revision, đối tác, diễn giải, nội địa/quốc tế, hạn phản hồi, trạng thái; tìm/lọc/phân trang server |
| Lập yêu cầu | Đầu phiếu hai cột, tab chi tiết/giao hàng/điều kiện/tệp; lưới nhiều dòng có lookup, đơn vị, lượng, quy cách, thêm/di chuyển/nhân/xóa dòng |
| Nháp | Lưu server khi chưa đủ nội dung; không hiển thị cho Seller; không trừ lượt kể cả khi hủy trước gửi |
| Gửi | Kiểm tra tên/lượng hàng, nội dung, nơi nhận, hạn phản hồi, sample policy, quyền và onboarding; lưu snapshot lần phát hành |
| Điều kiện | Trường dữ liệu cấu trúc, độc lập với message: thị trường, tiền, giao, thanh toán, Incoterm/địa điểm, contact và yêu cầu chứng từ |
| Thử lại | Idempotency cho lưu/gửi; retry sau timeout gửi đã commit dùng lại lệnh gửi, không lưu lại hoặc tạo phiếu thứ hai |
| Điều chỉnh | Chỉ Buyer, khi còn nhận báo giá và chưa có cam kết thương mại; giữ snapshot các bản cũ, tăng revision; không sửa âm thầm bản đã gửi |
| Báo giá theo nguồn | Ghi revision RFQ mà báo giá dựa vào. Buyer sửa RFQ thì báo giá cũ bị chặn submit/publish/accept; Seller lập revision báo giá theo bản yêu cầu mới |
| Đóng RFQ | Ngừng nhận báo giá mới; không xác nhận thực hiện giao dịch. Báo giá đã phát hành còn hiệu lực vẫn được lựa chọn sau khi đóng nhận |
| Hoàn tất cũ | API `ConfirmFulfillment` trả 410 cho cả Buyer/Seller, không tạo trạng thái mua hàng hoàn tất trên RFQ. Dữ liệu Completed cũ vẫn được tra cứu |
| Mẫu | Dùng cùng phiếu chuẩn, lọc riêng; một sản phẩm hỗ trợ mẫu; đóng trao đổi không mở đánh giá mua hàng |
| Tệp | PDF/PNG/JPEG, 5 MB/tệp và 10 tệp/phiếu; chỉ Buyer tải lên ở nháp; tải xuống có kiểm tra quyền, Seller chỉ thấy phiếu đã gửi |
| Bản in | Dựng từ bản hiện hành hoặc snapshot đang xem; đủ hàng/điều kiện, escape HTML, không phụ thuộc tab đang mở |
| Liên kết | Trong RFQ mở được giấy báo giá/chứng từ liên quan; staff đã nhận quyền tổ chức Seller đọc RFQ đã gửi để lập báo giá, nháp Buyer vẫn riêng tư |

Các đường dẫn cũ được giữ làm đường vào giao diện mới: `/buyer/rfqs/new`, `/buyer/requests`, `/seller/requests`, `/rfqs` và các URL chi tiết. Không có lựa chọn quay lại giao diện RFQ cũ. CSS RFQ cũ đã gỡ khỏi source; phần RFQ hiện tại dùng `sales.css` và `rfq-document.css`.

## API và dữ liệu

- `POST /api/v1/rfqs/drafts`: lưu nháp mới, cần đối tác xác định; nội dung có thể chưa đủ để gửi.
- `PUT /api/v1/rfqs/{id}/draft`: sửa nháp; `publishRevision=true` để phát hành điều chỉnh của yêu cầu đang mở.
- `POST /api/v1/rfqs/{id}/actions`: Submit/Respond/Message/Decline/Close/Cancel theo quyền và version. Client mới gửi request key.
- Endpoint `POST /api/v1/rfqs` gửi trực tiếp cũng dùng kiểm tra dữ liệu cấu trúc và trạng thái Open; không tạo RFQ theo cách cũ chỉ có message.
- List có `kind`, `status`, `search`; điều kiện quyền/lọc áp dụng trước count/pagination.
- `POST /api/v1/rfqs/{id}/files`, `GET /api/v1/rfqs/{id}/files/{fileId}` cho tệp private.
- Số phiếu cấp dưới khóa SQL theo Buyer, giữ số đã cấp kể cả khi hủy. Revision có unique key theo RFQ. Lệnh lưu/gửi có actor + key unique.
- Các lệnh RFQ điều chỉnh và báo giá dùng cùng khóa workflow để ngăn Buyer sửa yêu cầu đồng thời Seller/Buyer chốt báo giá dựa trên bản cũ.

Nháp chuyển Open khi gửi; Submitted/Responded/Completed là trạng thái dữ liệu lịch sử vẫn được đọc. Seller không đọc được nháp chưa gửi, kể cả nháp đã hủy. Phiếu đã gửi rồi hủy vẫn giữ lịch sử của hai bên.

Migration: `20261113083624_ReplaceLegacyRfqWithDocumentWorkflow`. Bổ sung số/revision/thời điểm gửi, snapshot, command key, tệp RFQ và revision nguồn trên báo giá. Cột revision của cả RFQ cũ và báo giá cũ bắt đầu ở **1**, tránh sai lệch phiên bản khi nâng cấp. Không xóa RFQ, review hay chứng từ cũ; không parse nội dung lịch sử để tự tạo cam kết thương mại.

Đã áp dụng migration vào database local theo cấu hình dự án sau khi kiểm tra SQL test riêng. Không tạo phiếu minh họa trong database thật.

## Kiểm chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Toàn bộ backend integration tests | 204 đạt, 0 lỗi, 0 bỏ qua |
| Nhóm RFQ + thương mại sau chỉnh quyền/phiên bản | Có trong TRX mới và test toàn bộ |
| TypeScript + production build | Đạt; còn cảnh báo bundle lớn |
| Lint | Exit 0; còn warning React/hooks |
| `rfq-document-browser-smoke.mjs` | Đạt: compose, draft, lỗi lưu/retry, lỗi submit sau commit/retry, điều chỉnh, xem/in bản cũ, tìm/lọc, Seller chuyển lập báo giá, VI/EN |
| `sales-browser-smoke.mjs` | Đạt: báo giá, duyệt, phát hành và danh sách sau thay RFQ |
| Browser | 320/375/768/1440px, không tràn toàn trang, ô short tối đa 160px, không exception JS chưa bắt |

Browser dùng API giả lập để kiểm tra UI; SQL integration tests kiểm tra phân quyền và dữ liệu thật trong database test riêng. Đã kiểm tra nháp không tính quota, cả nháp hủy; Seller không thấy nháp; gửi đồng thời không vượt quota; lịch sử và tệp không lộ cho người ngoài; RFQ không mở hoàn tất giao dịch mới.

Ảnh kiểm chứng:

- `.local/rfq-document-new-1440.png`, `.local/rfq-document-new-320.png`.
- `.local/rfq-document-register-1440.png`, `.local/rfq-document-register-320.png`.
- `.local/rfq-document-history-1440.png`, `.local/rfq-document-seller-vi-320.png`.

TRX: `VYGO_BE/VYGO.Tests/TestResults/rfq-full-regression.trx`.

## Vận hành và phạm vi

Sau migration, khởi động lại API trong Visual Studio và refresh FE để nạp controller/service mới. Không cần tạo lại tài khoản hay dữ liệu RFQ. Không dừng phiên debug của người dùng trong đợt này.

RFQ nhiều Seller và so sánh nhiều nguồn thuộc giai đoạn mở rộng đã nêu trong đặc tả; bản này tiếp tục một RFQ một Seller. Các giới hạn tích hợp ERP/kho/hóa đơn tự động của [đợt thương mại trước](SALES-WORKFLOW-2026-11-13.md) vẫn giữ đúng phạm vi; thay RFQ không được hiểu là đã triển khai các adapter đó.
