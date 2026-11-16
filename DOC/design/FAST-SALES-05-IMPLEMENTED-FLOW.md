# Luồng vận hành RFQ – bán hàng hiện đã triển khai

**Cập nhật 16/11/2026 — bỏ lập phiếu nhận hàng bên Buyer:** không tạo mới `Receipt`, không yêu cầu nhận/kiểm hàng để hoàn tất và không tự ghi nhận lượng đã nhận. Luồng chuẩn là đơn hàng → giao hàng → thanh toán → hai bên xác nhận hoàn tất. Phiếu nhận hàng cũ giữ nguyên để tra cứu/đối soát; phiếu chưa gửi được hủy và không chặn hoàn tất. Khi cả hai bên hoàn tất, hệ thống chốt lượng giao trừ lượng trả cho lịch sử mua hàng.

**Cập nhật 16/11/2026 — bỏ bước phiếu xuất bán:** luồng chuẩn đi từ đơn hàng sang giao hàng, Buyer nhận/kiểm hàng, ghi nhận thanh toán và hai bên hoàn tất. Không tạo mới phiếu xuất bán (`Issue`); nếu cần hóa đơn tham chiếu, Seller có thể lập trực tiếp từ đơn hoặc giao hàng. Phiếu xuất bán cũ đã xác nhận vẫn được giữ và đối soát như trước; phiếu chưa gửi chỉ còn thao tác trao đổi/hủy và không chặn giao hàng. Link tạo phiếu xuất bán cũ quay về chứng từ nguồn.

**Bản hiện hành đã chuyển sang đơn hàng của sàn:** [hướng dẫn và kiểm chứng đợt điều chỉnh](../verification/MARKETPLACE-ORDER-EXPERIENCE-2026-11-13.md). Các đoạn yêu cầu Payment/hoàn tất qua Invoice trong bản ghi dưới đây phản ánh tuyến chứng từ trước đây, hiện không còn bắt buộc cho luồng chuẩn.

**Cập nhật mô hình sàn:** đọc [nguyên tắc VYGO và hoa hồng](VYGO-MARKETPLACE-PRINCIPLES.md). Nội dung chứng từ dưới đây phản ánh bản đã triển khai, không định nghĩa VYGO là phần mềm kế toán. Admin có phân hệ giám sát giao dịch/phí sàn riêng.

Cập nhật 13/11/2026. Tài liệu này mô tả chức năng FE + BE đang có, bổ sung cho đặc tả mục tiêu 01–04. Phạm vi vận hành là **VYGO quản lý cam kết, giao nhận và đối soát chứng từ tham chiếu**. FAST/MISA, ngân hàng và đơn vị hóa đơn vẫn là nguồn chứng từ kế toán thực tế khi chưa cấu hình tích hợp.

## 1. Luồng chuẩn để chạy thử

```mermaid
flowchart TD
  A[Buyer lập RFQ và gửi] --> B[Seller lập giấy báo giá]
  B --> C[Trình duyệt nội bộ]
  C --> D[Người có quyền duyệt]
  D --> E[Seller phát hành đúng phiên bản]
  E --> F[Buyer chấp nhận điều kiện]
  F --> G[Đơn trực tiếp hoặc hợp đồng khung]
  G --> H[Đơn hàng: duyệt rồi Buyer chấp nhận]
  H --> I[Giao hàng / Xuất bán tham chiếu]
  I --> J[Buyer nhận và kiểm tra chất lượng]
  I --> K[Hóa đơn tham chiếu]
  K --> L[Khai báo khoản thanh toán]
  L --> M[Seller đối chiếu thực thu và xác nhận]
  J --> N[Đối soát tiến độ, hóa đơn, tiền, vụ việc]
  M --> N
  N --> O[Hai bên xác nhận hoàn tất trên cùng dữ liệu]
```

Hóa đơn cũng có thể lập từ đơn trước khi giao. Hóa đơn không tự làm tăng lượng đã giao. Giao hàng/xuất bán và nhận hàng vẫn phải được ghi nhận theo bước thực hiện thực tế.

## 2. Vai trò và thao tác

| Bước | Người thực hiện | Thao tác và kiểm tra |
| --- | --- | --- |
| RFQ | Buyer | Lưu nháp; nhập điều kiện, dòng hàng, tệp; kiểm tra và gửi. Nháp chưa tiêu hao hạn mức gửi và chưa lộ cho Seller |
| Giấy báo giá | Seller/nhân sự lập phiếu | Lấy RFQ, nhập giá, thuế, chiết khấu, phí, thời hạn, điều kiện giao/nhận/thanh toán |
| Duyệt | Chủ Seller hoặc người duyệt được mời, đã nhận lời | Trình duyệt; duyệt tuần tự/All/Any theo cấu hình trên phiếu; trả sửa phải có lý do |
| Phát hành | Seller/nhân sự có quyền | Chỉ báo giá đã duyệt và còn hạn được phát hành; Buyer nhìn thấy bản được phát hành |
| Chấp nhận thương mại | Buyer | Xác nhận đúng phiên bản, lượng, giá, thuế, phí và điều kiện. Duyệt nội bộ không thay bước này |
| Hợp đồng/đơn | Seller lập; nội bộ duyệt; Buyer chấp nhận | Nguồn đã chốt và còn hạn; kiểm tra phần lượng còn lại; nháp giữ nguồn ngay khi lưu |
| Giao / xuất | Seller | Lập từng đợt, xác nhận lượng thực tế. Xuất tham chiếu cần số và đơn vị phát hành chứng từ gốc |
| Nhận | Buyer | Nhập lượng nhận, đạt, không đạt. Chưa đánh giá hết chất lượng được giữ là chờ kiểm tra |
| Kiểm tra bổ sung | Buyer | Lập phiếu kiểm tra từ phiếu nhận đã xác nhận, chỉ dùng lượng chưa được đánh giá; không sửa kết quả phiếu nhận cũ |
| Hóa đơn | Seller | Chọn nguồn; máy chủ phân bổ tiền, thuế, chiết khấu và phí từ nguồn; nhập số chứng từ và đơn vị phát hành thực tế |
| Thanh toán | Buyer khai hoặc Seller lập | Khai báo không tự làm tăng tiền đã thu. Seller kiểm tra nguồn xác nhận và đối chiếu thực thu trước khi xác nhận |
| Hoàn tất | Buyer và chủ/người duyệt Seller | Đối soát đạt rồi hai bên xác nhận. Bên thứ hai phải xác nhận trên cùng tập chứng từ và số liệu |

Nhân sự Seller chỉ có quyền sau khi nhận lời mời. Người lập phiếu không tự có quyền duyệt. Admin xác minh tài khoản không tự có quyền thương mại. Cấu hình hiện tại dùng chủ tài khoản Buyer cho quyết định phía mua; team/chi nhánh/ủy quyền nâng cao chưa thuộc cấu hình này.

## 3. Chọn nguồn khi lập đơn

- Từ báo giá đã chốt, chọn **Lập đơn hàng** hoặc **Lập hợp đồng khung**.
- Một báo giá gốc chỉ giữ nguồn cho một đơn trực tiếp hoạt động. Tạo revision không làm mất giới hạn này.
- Trong đơn trực tiếp, mục **Lấy thêm báo giá vào đơn hàng** cho phép gom các báo giá đã chốt, cùng hai bên, tiền tệ, thị trường, địa điểm, Incoterm, thanh toán, đóng gói, ngày giao và thuế suất phí tương thích.
- Có thể bỏ dòng hoặc giảm lượng trong lưới. Dòng vẫn giữ ID nguồn chính xác; không gộp các dòng chỉ vì trùng tên hàng.
- Khi lấy nguồn, FE điền lượng còn lại đã trừ các nháp đang giữ nguồn. Server kiểm tra lại dưới transaction khi lưu.
- Hủy đơn nháp giải phóng các nguồn của đơn đó; giữ lịch sử. Đơn đã chấp nhận không có thao tác hủy nháp để giải phóng nguồn.
- Cần nhiều đơn theo lịch: dùng hợp đồng khung và chia lượng theo từng đơn con.

Nếu điều chỉnh giá hoặc điều kiện tại đơn, hai bên cần kiểm tra và chấp nhận điều kiện của chính đơn đó. Giấy báo giá đã phát hành không bị sửa ngược theo đơn.

## 4. Giao nhận, hóa đơn và chất lượng

Ba tuyến thực hiện:

1. Đơn → Giao hàng → Xuất tham chiếu; Buyer nhận từ Giao hàng.
2. Đơn → Xuất tham chiếu trực tiếp; Buyer nhận từ Xuất tham chiếu.
3. Đơn → Hóa đơn trực tiếp → Buyer xác nhận nhận hàng trực tiếp, khi không có tuyến Giao/Xuất riêng.

Tuyến hóa đơn trước giao hàng: lập hóa đơn từ đơn, sau đó đi tuyến 1 hoặc 2. Khi có tuyến giao/xuất riêng, nhận hàng từ tuyến đó; không ghi thêm lần nhận trực tiếp từ hóa đơn. Nếu đã chọn nhận trực tiếp theo hóa đơn, không mở tuyến giao/xuất riêng để tính lại cùng nghĩa vụ hàng.

Tiến độ dòng đơn độc lập gồm đặt, giao, nhận, đạt còn lại sau hàng trả, trả lại, đóng lượng còn lại và lượng hóa đơn sau điều chỉnh phần chưa giao. Việc xác nhận hóa đơn hoặc khoản thu không tự xác nhận nhận hàng.

Giá/thuế/chiết khấu của chứng từ thực hiện phải khớp nguồn. Tiền, thuế và phí được phân bổ theo lượng; đợt cuối nhận phần chênh lệch làm tròn còn lại. Tổng hóa đơn qua các tuyến bị giới hạn theo cả lượng từng dòng và giá trị toàn đơn. Giao rồi xuất tham chiếu không tạo hai lần giao hàng và không ghi hai lần biến động kho.

## 5. Cọc, phân bổ, thu và hoàn tiền

| Nghiệp vụ | Cách thực hiện |
| --- | --- |
| Một khoản thu – nhiều hóa đơn | Lập Thanh toán từ một hóa đơn; thêm các hóa đơn cùng hai bên và tiền tệ; tổng phân bổ bằng số tiền khai báo |
| Một hóa đơn – nhiều khoản thu | Mỗi lần thu lập phiếu riêng; các nháp đang chờ đối chiếu giữ phần số dư để tránh khai trùng |
| Cọc trước hóa đơn | Từ đơn đã chốt, lập Nhận cọc. Seller xác nhận thực thu; tiền còn chưa phân bổ được hiển thị riêng |
| Phân bổ cọc | Mở phiếu cọc đã xác nhận, chọn Phân bổ tiền; chỉ phân bổ vào hóa đơn của đúng đơn hàng. Phân bổ không làm tăng lần nữa tiền đã thu |
| Hoàn tiền | Seller lập từ khoản Thanh toán/Cọc đã xác nhận, nhập số chứng từ chi thực tế và lý do. Nếu tiền đã gắn hóa đơn, chọn đúng phần phân bổ cần đảo |
| Xác nhận hoàn | Buyer xác nhận thực nhận. Phiếu hoàn nháp giữ hạn mức hoàn nhưng chưa giảm tiền đã đối chiếu |

Server chặn vượt khoản thu, vượt số dư hóa đơn, phân bổ chéo đối tác/tiền tệ, hoàn vượt nguồn và ghi nhận cùng số tham chiếu ngân hàng hai lần. Tiền hoàn không xóa chứng từ thu gốc. Cọc đã hoàn được trừ khỏi phần cọc đang sử dụng; một khoản cọc mới vẫn phải có tham chiếu chuyển tiền mới.

Tiền được theo dõi theo nguyên tệ; không cộng VND, USD, EUR vào một tổng. Báo giá ngoại tệ cần tỷ giá VND tham chiếu, ngày và nguồn trước khi trình/phát hành/chấp nhận; VYGO không tự gán tỷ giá 1 cho ngoại tệ. Đây là thông tin tham chiếu, không tự ghi chênh lệch tỷ giá vào sổ kế toán.

## 6. Hàng trả, điều chỉnh giảm và vụ việc

Hàng trả: từ phiếu nhận đã xác nhận, Buyer hoặc Seller lập Hàng bán trả lại, nêu lượng thực trả. Seller xác nhận tiếp nhận với chứng từ nguồn. Từ hóa đơn, Seller lập Điều chỉnh giảm tham chiếu, chọn phiếu hàng trả đúng đơn và lượng được đối ứng. Không thể dùng cùng lượng hàng trả để giảm nhiều lần.

Phần đã lập hóa đơn nhưng chưa giao: sau khi hai bên thống nhất đóng lượng còn lại, có thể lập Điều chỉnh giảm cho đúng lượng đã đóng, không chọn phiếu hàng trả. Lượng/tiền điều chỉnh không vượt nguồn. Nếu đã thu thừa, tiếp tục hoàn tiền và đảo phân bổ. Phần đóng đã có chứng từ điều chỉnh giảm không được bỏ đóng trực tiếp để khôi phục lượng cũ; cần cam kết mới cho phần đặt thêm.

Vụ việc: tại tab **Tiến độ & đối soát** của đơn, mở vụ việc, tải bằng chứng ở tab Tệp đính kèm, đề xuất phương án. Bên còn lại chấp nhận hoặc yêu cầu xử lý lại. Chỉ sau chấp nhận mới giải phóng lý do treo của vụ việc đó. Bỏ treo thủ công không thể thay bước thống nhất phương án. Các lý do treo khác vẫn độc lập.

Mở vụ việc hoặc lập chứng từ điều chỉnh sau hoàn tất sẽ mở lại yêu cầu đối soát; không giữ nhãn hoàn tất cũ khi bằng chứng giao dịch đã thay đổi.

Điều chỉnh giảm hiện áp dụng hàng trả và hủy lượng chưa giao đã thống nhất. Điều chỉnh tăng giá, thay thế hóa đơn điện tử, ghi sổ và khai thuế do hệ thống kế toán/đơn vị phát hành xử lý; không suy ra việc phát hành hợp pháp từ một phiếu tham chiếu VYGO.

## 7. Đóng và hoàn tất

**Đóng phần còn lại** cần hai bên thống nhất, có lý do, không còn nháp/phê duyệt con đang chờ. Hệ thống lưu riêng lượng chưa giao được đóng. Đóng không xóa lượng đã thực hiện, hóa đơn hay công nợ. Vẫn có thể nhận/kiểm tra hàng đã giao, lập hóa đơn đối ứng và ghi thu/hoàn thực tế theo nguồn hợp lệ.

**Hoàn tất giao dịch** cần đồng thời:

1. Đơn đã chấp nhận; không còn treo hoặc vụ việc chưa giải quyết.
2. Lượng giao cộng lượng đã thống nhất đóng bằng lượng đặt.
3. Nhận đủ lượng đã giao; lượng đạt còn lại cộng lượng hàng trả đã xử lý bằng lượng giao.
4. Lượng hóa đơn đã đối ứng khớp nghĩa vụ giao hàng; hàng trả có điều chỉnh giảm đầy đủ.
5. Không còn chứng từ nháp, chờ duyệt hoặc chờ chấp nhận trong chuỗi liên quan.
6. Công nợ bằng 0; không còn thu thừa chưa hoàn hoặc tiền chưa phân bổ.
7. Hai bên xác nhận cùng bằng chứng. Chứng từ/số liệu thay đổi thì phải xác nhận lại.

Đơn hoàn tất lưu `CompletedAt`, có trạng thái đóng và nhãn **Đã hoàn tất giao dịch**. Đóng đơn đơn thuần không tạo `CompletedAt`. Quyền viết đánh giá giao dịch mới dùng hoàn tất và lượng thực đạt; lịch sử RFQ Completed cũ vẫn được giữ theo căn cứ cũ.

## 8. Chạy tại local

- Đã áp dụng migration local; không tạo đơn/báo giá/thanh toán minh họa trong database thật.
- Khởi động lại API đang debug để nạp controller/service mới; refresh FE.
- Seller vào `/seller/sales`, Buyer vào `/buyer/sales`; bắt đầu từ RFQ đã gửi để có nguồn hợp lệ.
- Khi ở đơn hoặc chứng từ thực hiện, mở tab **Tiến độ & đối soát** để xem chứng từ liên quan và các việc còn lại. Không cần đoán lý do đơn chưa hoàn tất từ nhãn trạng thái.

Kết quả kiểm chứng và các phần mở rộng chưa triển khai nằm tại [biên bản đợt hoàn thiện](../verification/SALES-COMPLETION-2026-11-13.md).
