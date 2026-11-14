# ADR-0007 — Thông tin và cấu trúc khu vực người mua

Ngày: 12/11/2026. Yêu cầu: đọc tài liệu DOC, rà soát các thông tin/chức năng người mua còn thiếu và bổ sung sớm.

Nguồn chính: `VYGO_Dac_ta_Thiet_ke_ky_thuat_DATN_v1.0.docx`, mục 5–8, 10.4–10.6, 11–14. Tham chiếu: `VYBE_Trade_Proposal_FINAL_DaiHocDuyTan.docx`, mục 2–4. Các mục dưới đây phân biệt phần đã triển khai và phần cần module nghiệp vụ tiếp theo; không thay thế đặc tả gốc.

## Rà soát và thay đổi đã thực hiện

| Nhóm | Thiếu sót trước thay đổi | Bổ sung hiện tại |
| --- | --- | --- |
| Hồ sơ người mua | Tài khoản chỉ hiển thị thông tin đăng nhập; thông tin công ty bị giấu trong onboarding | `/buyer/profile`: doanh nghiệp, loại hình, quy mô, quốc gia, website, liên hệ, địa chỉ hóa đơn, mã số thuế/VAT, số đăng ký |
| Nhận hàng | Chỉ có thị trường/cảng đến dạng tự do | Người nhận, điện thoại người nhận, địa chỉ nhận hàng/mẫu, mã bưu chính; hiển thị trong Hồ sơ |
| Điều kiện mua | Ngân sách dạng tự do chưa có tiền tệ; thiếu điều kiện thanh toán, quy cách đóng gói và yêu cầu mẫu | Thêm các trường tùy chọn vào nhu cầu, bước xem lại và trang `/buyer/needs` |
| Gửi RFQ | Phải nhập lại điều kiện đã lưu | Điền sẵn địa chỉ, tiền tệ, điều kiện thanh toán, đóng gói và yêu cầu mẫu, cho phép sửa trước khi gửi |
| Mẫu thử | Yêu cầu mẫu bị trộn trong hộp RFQ | `/buyer/samples` lấy riêng Kind=Sample từ API, có trạng thái, phân trang và mở lịch sử trao đổi |
| Theo dõi | Chưa lọc được trạng thái | Bộ lọc trạng thái RFQ/mẫu; SQL lọc trước khi đếm và phân trang |

Menu hiện tại: Tổng quan → Hồ sơ → Nhu cầu → Nguồn cung → Báo giá → Mẫu thử → Tài khoản. Menu giữ khả năng cuộn khi màn hình thấp. Báo giá tiếp tục chứa toàn bộ yêu cầu kết nối để giữ hành vi cũ; Mẫu thử là góc nhìn chuyên biệt.

## Dữ liệu và tương thích

Các trường mới trong `BuyerProfile`: `taxId`, `registrationNumber`, `businessAddress`, `recipientName`, `recipientPhone`, `deliveryAddress`, `postalCode`, `currency`, `paymentTerms`, `packaging`, `sampleRequirements`.

- Trường mới không bắt buộc, hồ sơ cũ vẫn dùng được. Khi hydrate từ server, trường chưa có nhận chuỗi rỗng từ mẫu mặc định.
- Tiếp tục dùng bản nháp onboarding JSON lưu API/SQL theo owner, version chống ghi đè và bản dự phòng trình duyệt; không tạo nguồn dữ liệu thứ hai, không cần migration.
- Hoàn tất hồ sơ kiểm tra tối đa 200 ký tự mỗi trường mới và allowlist tiền tệ. Mã số doanh nghiệp là tự khai, không tự cấp trạng thái xác minh Buyer.
- Hồ sơ/địa chỉ không được thêm vào public supplier/product DTO. Không tự gửi mã số thuế, số điện thoại hoặc thông tin hóa đơn cho Seller.
- Điều kiện từ hồ sơ hiển thị trong form RFQ; chỉ bản người mua gửi được lưu vào message của RFQ. Sửa hồ sơ sau đó không đổi RFQ đã gửi. Tổng nội dung RFQ vẫn giới hạn 3.000 ký tự.
- Các điều kiện này hiện phục vụ trao đổi, chưa phải giá chốt, nghĩa vụ thanh toán hoặc trường điều kiện cấu trúc của Quotation/TradeOrder.
- `GET /api/v1/rfqs?page=1&kind=Sample&status=Responded`: tham số tùy chọn, allowlist và ownership giữ nguyên; không lọc riêng trên một trang kết quả ở frontend.

## Những phần phải triển khai tiếp theo theo đặc tả

| Chức năng | Thông tin người mua cần thấy | Thiết kế cần giữ ngay từ đầu |
| --- | --- | --- |
| Yêu cầu mua nội địa (P0) | Mã yêu cầu, sản phẩm, số lượng/đơn vị, giao hay tự lấy, người nhận/địa chỉ, ngày mong muốn, hạn phản hồi | `PurchaseRequest` và `PurchaseOffer` riêng; không biến RFQ thành đơn mua |
| Báo giá chính thức (P0) | Phiên bản, giá từng dòng, tiền tệ, phí giao hàng, điều kiện thanh toán, Incoterm, ngày hết hạn | `Quotation` bất biến sau gửi; chỉ phiên bản hiện hành còn hạn được chấp nhận; unique version, rowversion và idempotency |
| Đơn hàng & giao nhận (P0) | Mã đơn, nguồn PR/RFQ, đối tác, snapshot sản phẩm/giá/địa chỉ, tổng tiền, tiến độ, chứng từ giao nhận | `TradeOrder` riêng, snapshot điều khoản khi chốt; nhận hàng và xác nhận hoàn tất theo state machine; không dùng trạng thái RFQ để giả định có đơn |
| Khiếu nại / hỗ trợ giao dịch (P0) | Đơn liên quan, lý do, bằng chứng private, hạn xử lý, tiến độ/kết quả | `Dispute` liên kết Order, ownership và lịch sử quyết định; dừng hoàn tất theo quy tắc đặc tả |
| Thông báo (mục 14.2) | RFQ được phản hồi, báo giá gần hết hạn, thay đổi đơn, khiếu nại | Event/outbox, recipient, readAt và deep link; tách email giao dịch khỏi marketing opt-in; không coi mọi RFQ là chưa đọc |
| Đã lưu / so sánh (đề xuất trải nghiệm) | Nhà cung cấp/sản phẩm đã chọn; MOQ, năng lực, chứng nhận, ngày cập nhật và điểm chưa xác nhận | Bảng theo Owner + Target unique; lấy lại thông tin công khai hiện hành; nguồn cung ẩn không tiếp tục lộ bản cache; so sánh cùng đơn vị/tiền tệ |
| Chứng từ giao dịch (liên quan P0) | Báo giá đã chốt, chứng từ giao nhận và tài liệu được phép chia sẻ | Liên kết Order/Request, storage private, quyền hai bên, file hash, signed URL; không cho Buyer tải bằng chứng xác minh nội bộ Seller |
| Dịch vụ hỗ trợ / kiến thức thị trường (P1) | Logistics, kiểm nghiệm, chứng nhận; nội dung thị trường có nguồn và ngày cập nhật | Provider/Referral và TradeIntelArticle riêng theo đặc tả; không đưa nội dung quy định chưa kiểm tra vào UI |
| Tùy chọn liên hệ (P1) | Ngôn ngữ trao đổi, múi giờ, kênh liên hệ, tùy chọn nhận thông báo | Enum/mã chuẩn; consent có thời điểm, phiên bản chính sách và khả năng rút lại |

Các module chưa có backend chưa được gắn nút thao tác hoặc số liệu giả trong menu. Khi triển khai Orders nên thêm một mục Đơn hàng; chứng từ/khiếu nại nằm trong chi tiết đơn, thông báo có hộp riêng; Đã lưu chỉ thêm sau khi có lưu server theo tài khoản.

## Kiểm tra

Frontend: build TypeScript/Vite và lint. Backend: build solution; integration tests kiểm tra hồ sơ mới lưu/đọc từ client khác, kiểm tra giá trị không hợp lệ, cách ly tài khoản, lọc Kind/Status trước phân trang và từ chối bộ lọc lạ. Kết quả chạy thực tế ghi tại `DOC/verification/BUYER-WORKSPACE-2026-11-12.md`.
