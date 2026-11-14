# Triển khai các đầu việc điều chỉnh VYGO về mô hình sàn

Ngày 13/11/2026. Căn cứ: chủ dự án đồng ý triển khai các đầu việc trong [báo cáo rà soát](../design/VYGO-MARKETPLACE-FLOW-AUDIT-2026-11-13.md). Tài liệu này mô tả phần đã triển khai, thay các mô tả hiện trạng tương ứng trong báo cáo rà soát.

## 1. Luồng chính hiện hành

```mermaid
flowchart TD
  P[Admin đề xuất chính sách phí cho Seller] --> A[Seller chấp nhận chính sách]
  R[Buyer gửi RFQ] --> Q[Seller lập và gửi báo giá]
  Q --> B[Buyer đặt hàng từ báo giá]
  A --> B
  B --> S[Chờ Seller xác nhận]
  S --> C[Seller xác nhận đơn]
  S --> E[Seller đề xuất đổi điều kiện]
  E --> U[Buyer chấp nhận lại đúng điều kiện mới]
  U --> C
  C --> D[Giao và nhận theo đợt]
  C --> M[Buyer trả trực tiếp Seller]
  M --> V[Seller đối chiếu thực nhận]
  V --> F[Hoa hồng theo thực thu sau hoàn]
  D --> X[Đủ hàng/tiền/chất lượng, hết vụ việc]
  V --> X
  X --> Z[Hai bên xác nhận hoàn tất]
  F --> K[Đối soát phí theo kỳ / Nhắc phí trên sàn]
  K --> T[Seller trả VYGO riêng]
```

Giao nhận và thanh toán là các tiến độ độc lập; có thể đặt cọc trước giao, chia đợt, trả hàng và hoàn tiền. Hóa đơn/phiếu xuất/phiếu điều chỉnh kế toán không là bước bắt buộc của luồng chính. Tiền hàng Buyer–Seller và phí Seller–VYGO vẫn tách riêng.

## 2. Các đầu việc đã hoàn thành

| Đầu việc | Hành vi FE + BE hiện có |
| --- | --- |
| RFQ/deadline | Hạn nhận báo giá kiểm tra cả lúc trình/phát hành; khi hết hạn không còn nút gửi báo giá mới. RFQ hiển thị thông báo hết cửa sổ nhận phản hồi. Báo giá đã phát hành vẫn có thời hạn hiệu lực riêng để Buyer đặt đơn |
| Thông báo | Thông báo trong sàn cho RFQ mới/sửa/trao đổi, báo giá phát hành, đặt đơn, xác nhận/thay đổi điều kiện, thu/hoàn/giao nhận, hoàn tất và phí sàn. Có đánh dấu đã đọc; liên kết mở RFQ hoặc giao dịch; quyền kiểm tra lại ở API |
| Duyệt tùy cấu hình | Chủ Seller cấu hình yêu cầu duyệt nội bộ tại trang Hoa hồng & thông báo. Khi không bắt buộc, chủ/người có quyền duyệt được gửi báo giá ngay. Nhân sự lập phiếu không tự có quyền bỏ qua duyệt |
| Buyer đặt đơn | Có “Đặt hàng từ báo giá” cho báo giá đã gửi/còn hạn. Buyer chọn lượng, nơi/ngày giao; giá/thuế/chiết khấu theo nguồn, server chặn tự đổi giá. Lưu nháp rồi gửi đặt hàng |
| Nháp riêng của Buyer | Seller chưa xem được nháp Buyer chưa gửi. Nháp này chưa giữ nguồn báo giá; Seller vẫn có thể sửa đổi/phát hành bản mới. Khi gửi đặt hàng mới kiểm tra và giữ nguồn trong transaction; hai yêu cầu đồng thời không dùng trùng báo giá |
| Seller xác nhận | Đơn có trạng thái Chờ Seller xác nhận; người có quyền xác nhận, đề xuất đổi điều kiện hoặc từ chối. Điều kiện đổi phải trình/gửi lại và được Buyer chấp nhận; không phát sinh giao/thu khi chưa chốt |
| Nguồn bị từ chối/hủy | Đơn Buyer bị từ chối giải phóng nguồn để gửi đề nghị mua lại. Nhấp đúp/retry giữ cùng kết quả; không tạo hai cam kết |
| Theo dõi đơn | Mặc định mở Tiến độ & đối soát, có timeline từ các bước, lượng đặt/giao/nhận/đạt/trả/đóng phần còn lại, các thao tác theo quyền và bằng chứng liên quan |
| Menu gọn | Mặc định Đơn hàng, Báo giá, Thanh toán, Hoàn tiền. Hợp đồng, xuất/hóa đơn/điều chỉnh và phân bổ cũ ở Nâng cao. Hoa hồng của Seller nằm trong tab riêng, không đẩy timeline xuống sau một màn phí dài |
| Tiền theo đơn | Order là nguồn trực tiếp của Payment, nhiều lần khai/xác nhận. Cọc/thu qua hóa đơn cũ vẫn đọc và đối soát. Cọc phân bổ sau không bị cộng lần hai; thu/hoàn trùng hoặc vượt nguồn bị chặn |
| Trả/hoàn không hóa đơn | Hàng trả từ nhận hàng; Seller xác nhận thực nhận lại. Nghĩa vụ theo đơn giảm đúng phần hàng trả/phần còn lại đã thống nhất đóng. Hoàn từ khoản thu gốc, Buyer xác nhận; không bắt Invoice/Credit để đi tiếp |
| Hoàn tất theo đơn | Cần đủ nghĩa vụ hàng/chất lượng/tiền, không có thu dư/vụ việc/treo hoặc thao tác thực hiện còn chờ. Không bắt lượng hóa đơn khớp giao. Nháp hóa đơn tham chiếu không chặn hoặc làm lệch bằng chứng xác nhận giữa hai bên |
| Chính sách phí cho đơn mới | Không gửi/chốt đơn mới khi chưa có policy hợp lệ Seller đã chấp nhận. Không gửi tỷ lệ cũng không tự trở thành 0%; miễn phí phải là chính sách 0% được nhập rõ và chấp nhận |
| Thực thu thống nhất | Buyer/Seller/Admin và hoa hồng cùng dùng tiền thực thu sau hoàn theo đơn, gồm cọc chưa phân bổ. Có số riêng: nghĩa vụ theo đơn, khai báo chờ xác nhận, đã nhận, đã hoàn, thực thu, còn thiếu, thu dư và phần phân bổ hóa đơn tham khảo |
| Admin theo dõi | Có đơn đã gửi chờ Seller, đơn chờ Buyer chấp nhận lại, đã chốt/đóng/hoàn tất, bị từ chối/hủy sau gửi. Không mở nháp riêng chưa gửi của Buyer hoặc báo giá nháp nội bộ |
| Đối soát phí theo kỳ | Lập bảng theo Seller/nguyên tệ/khoảng ngày UTC và hạn trả. Giữ snapshot đầu kỳ/phát sinh/tổng phí/đã trả/dư tại chốt kỳ. Dư hiện tại của các đơn trong bảng hiển thị riêng |
| Xuất và nhắc phí | Xuất CSV của bảng đối soát; nhắc trong sàn tối đa một lần/bảng/24 giờ khi còn dư. Thu phí vẫn ghi theo đơn, không thu lần nữa chỉ vì lập bảng kỳ mới |
| Gửi mẫu | Gỡ menu/nút tạo từ sản phẩm/NCC, ngừng picker tạo mẫu. Tạo mới/submit Sample bị API trả 410 SAMPLE_WORKFLOW_RETIRED. Link tạo cũ giải thích ngừng hỗ trợ; lịch sử và tệp cũ vẫn tra cứu được |

## 3. Cách chạy thử

### Chuẩn bị chính sách trước đơn đầu tiên

1. Admin mở `/admin/commissions`, tìm/chọn Seller, nhập tỷ lệ và điều khoản. Không cần có đơn cũ để cấu hình được chính sách.
2. Chủ Seller mở `/seller/commissions`, đọc và chấp nhận policy. Có thể bật/tắt yêu cầu duyệt nội bộ cho các phiếu mới.
3. Không seed tỷ lệ vào doanh nghiệp thật. Đơn lịch sử chưa có policy tiếp tục hiển thị thiếu chính sách để đối soát, không tự gán phí hồi tố.

### Mua bán thông thường

1. Buyer lập/gửi RFQ; Seller mở yêu cầu và lập báo giá.
2. Seller nhỏ có thể dùng Gửi báo giá khi không bắt duyệt; doanh nghiệp dùng tuyến duyệt đã cấu hình rồi phát hành.
3. Buyer mở báo giá, chọn Đặt hàng từ báo giá, điều chỉnh lượng/nơi/ngày nhận; lưu nháp, kiểm tra và Gửi đặt hàng.
4. Seller mở đơn ở `/seller/sales`, xác nhận hoặc đề xuất thay đổi. Đề xuất thay đổi chưa được Buyer chấp nhận không phải đơn đã chốt.
5. Từ đơn đã chốt, dùng Giao hàng và Thanh toán. Buyer xác nhận Nhận hàng từ đợt giao; Seller xác nhận tiền thực nhận. Không cần tạo hóa đơn để ghi tiền theo đơn.
6. Mở tab Tiến độ & đối soát để xem phần còn lại; hai bên xác nhận hoàn tất khi đủ điều kiện. Nếu trả hàng/hoàn thì đi đúng nguồn và xác nhận thực nhận.

### Vận hành hoa hồng

- Admin `/admin/orders`: xem đơn và các chỉ tiêu thực thu đã thống nhất; xem phí riêng từng đơn.
- Admin `/admin/commissions`: lập kỳ đối soát, xuất CSV, đặt hạn trả và nhắc trên sàn.
- Seller `/seller/commissions`: xem thông báo, policy và các bảng kỳ.
- Khi Seller trả phí, Admin ghi nhận tại chi tiết đơn; không thay đổi thanh toán tiền hàng của Buyer.
- Bảng kỳ giữ số cũ tại cutoff; số dư hiện tại thay đổi theo thu/hoàn/điều chỉnh sau đó. Không cộng các bảng chồng kỳ thành nợ mới.

### Lịch sử mẫu

`/buyer/samples` và `/buyer/samples/:id` là đường tra cứu lịch sử, không nằm ở menu chính. Nháp mẫu cũ cho xem/hủy, không sửa để gửi mới; mẫu đã gửi giữ trao đổi/đóng theo quyền. Dữ liệu mẫu không trở thành đơn hoặc căn cứ đánh giá mua hàng/hoa hồng.

## 4. Tiền và tương thích dữ liệu

- Chính sách đã chốt vẫn là tổng thực thu sau hoàn, gồm thuế/phí nằm trong khoản Buyer trả; không tự đổi sang căn cứ tiền hàng trước thuế.
- Kết quả tiền làm tròn theo nguyên tệ; giữ phần chênh lệch đợt cuối. Hàng chiết khấu 100% nhưng có phí vẫn phải thanh toán phí; không coi tổng tiền dòng bằng 0 là cả đơn miễn phí.
- Nguồn hóa đơn/phân bổ cũ vẫn giữ; chuyển tiền theo đơn không tạo lại khoản thu hoặc chỉnh phiếu gốc. Chỉ tiêu nợ theo đơn và đối soát chứng từ hóa đơn tham khảo được phân biệt.
- Đóng phần còn lại cần hai bên thống nhất, lưu lượng riêng; trả hàng/hoàn có đối ứng. Không xóa lịch sử tiền đã nhận.
- Đơn mới có tỷ lệ phí cố định theo policy áp dụng. Chính sách mới không sửa tỷ lệ đơn đã có; dư phí Seller đã trả sau hoàn vẫn được hiển thị riêng.
- Admin không xác nhận tiền hàng hoặc chấp nhận đơn thay các bên. Xác nhận hiện dựa bằng chứng thủ công, không gọi là ngân hàng đã xác thực.

## 5. Migration và local

Schema bổ sung:

1. `20261113103518_MarketplaceOrderExperience` — cờ đơn Buyer, cài đặt duyệt, thông báo, bảng đối soát kỳ. Giữ cấu hình yêu cầu duyệt cho tổ chức đã có tuyến nhiều người/nhân sự; không tự bỏ duyệt các tác vụ đang chờ.
2. `20261113105442_LinkRfqNotifications` — liên kết thông báo tới đúng RFQ.

Đã áp dụng database local sau khi kiểm chứng trên database test riêng. Không xóa/chuyển dữ liệu mẫu, không seed policy/đơn/tiền vào dữ liệu doanh nghiệp thật. API không tự migrate khi khởi động. Không dừng phiên debug của người dùng; cần khởi động lại API để nạp code rồi refresh FE.

## 6. Kiểm chứng

| Kiểm tra | Bằng chứng |
| --- | --- |
| Backend toàn bộ | 242 đạt, 0 lỗi, 0 bỏ qua; `VYGO_BE/VYGO.Tests/TestResults/marketplace-v2-full.trx` |
| Ca mới | Buyer đặt/từ chối/sửa lại; khóa giá; policy bắt buộc; hai đặt hàng cạnh tranh; nháp Buyer riêng không giữ nguồn; hóa đơn nháp không cản hoàn tất; thu/hoàn trực tiếp; Admin cùng thực thu; snapshot kỳ/nhắc/đọc thông báo; phí khi dòng hàng giảm 100% |
| Tương thích | Kiểm thử nâng schema cũ, review, RFQ, quota, xác minh, tiền/lượng/nguồn cũ và Swagger trong suite toàn bộ |
| Frontend | TypeScript và production build đạt; lint exit 0, còn warnings React/hooks hiện có và một số effect ở màn mới; bundle chính còn lớn |
| Chrome mới | `scripts/marketplace-order-browser-smoke.mjs` đạt: mẫu ngừng tạo, Buyer đặt từ báo giá, Seller xác nhận, giao/nhận, tiền theo đơn không hóa đơn, timeline, hoàn tất hai bên, statement/nhắc, cấu hình Seller, VI/EN; 320/375/768/1440px, không exception JS |
| Chrome hồi quy | RFQ document, sales quotation, marketplace fee và sales settlement smoke đã đạt sau cập nhật fixture/menu mới |
| Model/migration | Không có model changes chưa có migration |

Browser smoke dùng API giả lập để kiểm tra thao tác FE; server/SQL tests kiểm tra tiền, quyền, concurrency và rollback. Không suy ra bất biến tài chính từ mock browser. Ảnh tại `.local/marketplace-v2-order-*.png`, `.local/marketplace-v2-statements-*.png`.

## 7. Giới hạn ngoài đợt này

- Nhắc phí là thao tác trong sàn có giới hạn lặp, chưa là email/SMS hoặc lịch nhắc tự động.
- Bảng kỳ hỗ trợ đối soát và CSV; thu phí gộp nhiều đơn, hoàn/cấn trừ phí dư xuyên đơn và hóa đơn phí sàn chưa triển khai. Admin vẫn ghi nhận phí thực nhận theo từng đơn.
- Chưa có ngân hàng/vận chuyển tự động, ví/escrow, RFQ nhiều Seller và bảng so sánh nhiều NCC. Không đánh đồng với khả năng đã có.
- Hợp đồng khung và chứng từ cũ vẫn truy cập ở phần nâng cao, không DROP dữ liệu. Quyền Buyer team/ủy quyền/hạn mức nâng cao chưa được mở rộng trong đợt này.
- Chưa có thử tải production, dashboard toàn sàn hoặc kiểm toán pháp lý. Khóa ngắn hiện vẫn dùng chung phân hệ để bảo vệ các bất biến tiền/lượng.
