# 02 — Đặc tả nghiệp vụ VYGO theo FAST

**Đã triển khai điều chỉnh theo mô hình sàn:** xem [luồng hiện hành và kiểm chứng](../verification/MARKETPLACE-ORDER-EXPERIENCE-2026-11-13.md). Buyer chủ động đặt từ báo giá; thanh toán/hoàn tất theo đơn không bắt hóa đơn; phí sàn có chính sách và đối soát kỳ; Sample mới ngừng tạo. Các tuyến chứng từ nâng cao trong tài liệu gốc được giữ làm tham khảo/tương thích.

**Điều chỉnh định hướng 13/11/2026:** [VYGO là sàn B2B, thu hoa hồng Seller](VYGO-MARKETPLACE-PRINCIPLES.md) là căn cứ ưu tiên. Buyer trả Seller trực tiếp; phí sàn tính trên tổng thực thu sau hoàn và Seller trả VYGO riêng. FAST chỉ tham khảo nghiệp vụ; không lấy các đề xuất kế toán/ERP dưới đây làm mục tiêu sản phẩm mặc định.

Ngày 13/11/2026. Trạng thái: bản 0.1 để rà soát trước code. Các quy tắc trong tài liệu này là thiết kế VYGO; căn cứ FAST và điểm cần xác minh nằm trong [tài liệu 01](FAST-SALES-01-REFERENCE.md). Không coi mã trạng thái hoặc mô hình dữ liệu đề xuất là mã nội bộ FAST.

## 1. Mục tiêu và ranh giới

Giữ cách vận hành theo chứng từ: nhập → kiểm tra → trình duyệt → phê duyệt → phát hành → lấy dữ liệu sang bước sau → theo dõi thực hiện → đóng. FE phải thể hiện đúng điều kiện được phép thao tác, BE quyết định quyền và trạng thái cuối cùng.

Toàn bộ phạm vi gồm RFQ, báo giá, duyệt, hợp đồng khung, đơn hàng, giao nhận, xuất kho, hóa đơn, thu tiền, công nợ tham chiếu, treo, đóng/bỏ đóng, giá/chiết khấu, báo cáo và liên kết phần mềm kế toán. Phần bán lẻ POS, sản xuất, tính giá thành, hoa hồng marketplace và kế toán sổ cái không tự phát sinh từ yêu cầu này; cần đặc tả riêng khi triển khai.

### 1.1 Hai phương thức vận hành kho và kế toán

| Phương thức | VYGO chịu trách nhiệm | Hệ thống ngoài chịu trách nhiệm |
| --- | --- | --- |
| Liên kết ERP — đề xuất giai đoạn đầu | Chứng từ thương mại, giao nhận, tham chiếu trạng thái kho/hóa đơn/thu tiền, đối soát | FAST/MISA/ERP ghi kho, phát hành hóa đơn và ghi sổ |
| Quản lý kho nghiệp vụ tại VYGO — giai đoạn sau | Danh mục kho/lô, phiếu nhập-xuất, sổ biến động và kiểm soát lượng | Kế toán/nhà cung cấp hóa đơn theo cấu hình tích hợp |

Mỗi doanh nghiệp chọn một nguồn chịu trách nhiệm cho từng loại dữ liệu. Không cộng biến động từ VYGO và ERP như hai phát sinh độc lập. Phương thức liên kết vẫn có màn hình tra cứu chứng từ; không hiển thị nút “Ghi sổ” khi chưa có khả năng đó.

### 1.2 Nguyên tắc nhiều doanh nghiệp

- Chứng từ thuộc một tổ chức/đơn vị; quyền Buyer/Seller cấp tài khoản hiện tại chưa đủ cho duyệt nội bộ.
- Seller có phiếu nội bộ và bản phát hành cho Buyer. Buyer không xem giá vốn, kho nội bộ, biên lợi nhuận, lý do duyệt nội bộ hoặc công nợ khách hàng khác.
- Đơn mua của Buyer và đơn bán của Seller liên kết một giao dịch đã thống nhất; giữ được số chứng từ riêng. Không tạo hai nghĩa vụ giao hàng hoặc hai khoản phải trả chỉ vì có hai góc nhìn.
- Admin nền tảng quản lý vận hành/xác minh; không có quyền duyệt giá, ký thay hoặc xác nhận nhận hàng thay đối tác mặc định.

## 2. Luồng tổng thể

```mermaid
flowchart TD
    R[Buyer lập và gửi RFQ] --> Q[Seller lập báo giá]
    Q --> QA[Trình duyệt nội bộ Seller]
    QA --> QS[Phát hành báo giá cho Buyer]
    QS --> N[Làm rõ hoặc đề nghị điều chỉnh]
    N --> Q
    QS --> O[Đơn hàng trực tiếp]
    QS --> C[Hợp đồng khung]
    C --> CA[Duyệt và xác nhận hợp đồng]
    CA --> O
    O --> OA[Duyệt nội bộ và xác nhận thương mại]
    OA --> H{Có lý do treo?}
    H -->|Có| HR[Xử lý treo có thẩm quyền]
    HR --> H
    H -->|Không| D[Giao hàng theo đợt]
    D --> W[Phiếu xuất bán hoặc tham chiếu ERP]
    W --> I[Hóa đơn hoặc tham chiếu nhà phát hành]
    I --> P[Thu tiền và phân bổ]
    D --> B[Buyer nhận và kiểm tra chất lượng]
    P --> Z[Đối soát và đóng]
    B --> Z
```

Sơ đồ thể hiện tuyến xuất trước hóa đơn. Tuyến hóa đơn trước xuất được cấu hình riêng, tham chiếu F02; không cho chứng từ tự tham chiếu hoặc tạo vòng kế thừa. Đặt cọc có thể trước giao hàng. Hợp đồng khung có thể có nhiều đơn con; giao và thu tiền có thể nhiều đợt.

RFQ là bước bổ sung của marketplace trước chuỗi bán hàng FAST. RFQ là nhu cầu; chỉ phản hồi tin nhắn không tạo báo giá, đơn hàng, doanh thu hoặc nghĩa vụ giao hàng.

## 3. Danh mục phải chuẩn bị

| Nhóm | Trường/cấu hình tối thiểu | Kiểm soát |
| --- | --- | --- |
| Tổ chức, đơn vị | Pháp nhân, chi nhánh, nhân sự, vai trò | Phân quyền theo tổ chức, không chỉ user ID |
| Khách hàng/nhà cung cấp | Mã nội bộ, pháp nhân đối tác, liên hệ, MST/đăng ký, địa chỉ | Một đối tác có mã khác nhau tại mỗi tổ chức; không công khai dữ liệu riêng |
| Hàng hóa | Mã hàng, tên VI/EN, quy cách, đơn vị cơ sở, đóng gói | Lưu snapshot khi phát hành; sửa catalog không sửa chứng từ cũ |
| Đơn vị tính | Mã, loại đại lượng, hệ số và độ chính xác | kg ↔ tấn mét = 1.000; bao/thùng/container phải có quy cách cụ thể |
| Kho và lô | Mã kho theo tổ chức, vị trí, lô, niên vụ, hạn dùng | Chỉ bắt buộc kho khi bước thực hiện thật sự cần kho |
| Tiền tệ/tỷ giá | Mã tiền, chữ số làm tròn, nguồn, ngày hiệu lực | VND nội tệ có tỷ giá 1; ngoại tệ không mặc định 1 |
| Giá bán | Loại giá, mặt hàng, đơn vị, tiền tệ, hiệu lực, mức lượng, ưu tiên | Không tìm thấy giá để trống; không biến thành miễn phí |
| Thuế | Mã xử lý thuế, thuế suất khi áp dụng, thời hạn chính sách | Phân biệt không chịu thuế, không kê khai và thuế suất 0%; không gán VAT chung cho nông sản |
| Thanh toán | Mã, các đợt, mốc tính hạn, số ngày, đặt cọc | Trống là chưa xác định; VYGO không tự suy ra trả ngay |
| Phê duyệt | Loại chứng từ, điều kiện, cấp, người duyệt, ủy quyền | Không có tuyến hợp lệ thì chặn trình, không tự thông qua |
| Số chứng từ | Tổ chức, đơn vị, loại phiếu, năm/kỳ, số chạy | Unique tại database; mã hiển thị tách ID bất biến |

## 4. Vai trò và quyền

| Quyền | Người thường được cấp | Điều kiện |
| --- | --- | --- |
| Lập/sửa báo giá | Kinh doanh Seller | Chứng từ thuộc tổ chức, còn ở trạng thái cho sửa |
| Trình duyệt | Người lập/người được giao | Dữ liệu đủ, có tuyến duyệt |
| Duyệt báo giá/đơn/hợp đồng | Người có quyền đúng loại phiếu | Đúng cấp, đúng hạn mức, đúng phiên bản |
| Phát hành báo giá | Người phụ trách Seller | Bản hiện hành đã được duyệt đủ |
| Chấp nhận/phản hồi thương mại | Đại diện được cấp quyền của mỗi bên | Đúng bản phát hành, còn hiệu lực, điều khoản được xác nhận |
| Lập giao/xuất | Vận hành/kho Seller | Đơn được phép thực hiện, lượng còn lại đủ |
| Xác nhận nhận/nghiệm thu | Nhân sự Buyer | Đúng đơn/đợt nhận, có lượng và kết quả kiểm tra |
| Ghi nhận hóa đơn/thu tiền | Kế toán được phân quyền | Nguồn hợp lệ, có chống trùng và đối soát |
| Treo/bỏ treo | Người quản lý được cấp riêng | Có lý do; bỏ treo không tự bỏ chặn tranh chấp hoặc đình chỉ |
| Đóng/bỏ đóng | Người được cấp theo loại phiếu | Kiểm tra nguồn, lượng còn lại, chứng từ sau |
| Đọc lịch sử | Người được phép xem phiếu | Tách lịch sử nội bộ với bản chia sẻ đối tác |

Người lập được tự duyệt chỉ khi chính sách cho phép rõ. Duyệt thay phải có người giao quyền, người nhận, loại phiếu, phạm vi và thời hạn. Không dùng ủy quyền để vượt quyền gốc hoặc để tự duyệt trái chính sách.

## 5. Vòng đời RFQ và báo giá

### 5.1 RFQ

`Draft → Open → Closed` hoặc `Cancelled`. Tình trạng đã có phản hồi/đã có báo giá là chỉ số bổ sung. Lưu hạn phản hồi và ngày cần hàng riêng. Tối thiểu một dòng hàng, lượng > 0, đơn vị hợp lệ, bên nhận rõ; cho lưu nháp thiếu dữ liệu nhưng không cho gửi.

Tin nhắn Buyer/Seller không đổi quyết định thương mại. Sửa yêu cầu đã gửi tạo bản sửa đổi có lịch sử và thông báo; thay đổi quan trọng làm báo giá cũ mang cờ “Cần xác nhận theo yêu cầu mới”, không âm thầm sửa báo giá.

### 5.2 Báo giá: ba trục thay cho một trường trạng thái khổng lồ

| Trục | Giá trị đề xuất |
| --- | --- |
| Duyệt nội bộ | Draft, PendingApproval, Approved, Rejected/Returned |
| Phát hành/thương mại | Unsent, Sent, ChangeRequested, Accepted, Declined, Superseded |
| Khả năng sử dụng | Open, ConvertedToOrder, Closed; Expired được tính từ thời hạn |

UI có thể hiển thị “Đã duyệt · Đã gửi · Còn hiệu lực”. “Được Buyer chấp nhận” không thay thế duyệt nội bộ. Tên quen thuộc FAST ánh xạ về các trục này, không nhận số thứ tự dropdown FAST làm mã API.

Tại một thời điểm chỉ một revision được mở cho quyết định thương mại mới. Khi phát hành revision thay thế, phải rút khả năng chấp nhận mới của bản cũ trong cùng transaction và thông báo đối tác. Quyết định đã có trên bản cũ không bị xóa; nếu đã chốt đơn, điều chỉnh theo đơn/phụ lục thay vì dùng revision mới để tạo đơn thứ hai. Bản nháp sửa đổi chưa phát hành không âm thầm vô hiệu bản đang gửi, trừ khi có thao tác rút bản riêng được ghi lịch sử.

### 5.3 Bảng hành động báo giá

| Hành động | Điều kiện | Kết quả/khóa |
| --- | --- | --- |
| Lưu nháp | Có quyền lập | Chưa gửi; không ảnh hưởng lượng hoặc kho |
| Trình | Đủ dữ liệu, tính tiền hợp lệ | Tạo vòng duyệt gắn phiên bản; hạn chế sửa |
| Duyệt | Đúng người/cấp | Còn cấp thì tiếp tục chờ; hết cấp mới Approved |
| Trả sửa | Có quyền tại bước hiện hành, nhập lý do | Về nháp; vòng mới không dùng quyết định cũ |
| Phát hành | Approved, còn hạn, đối tác hợp lệ | Tạo snapshot/PDF bất biến; ghi người, thời điểm, người nhận |
| Sửa sau phát hành | Có quyền tạo bản sửa đổi | Tạo revision mới; Buyer vẫn tra được bản đã nhận |
| Bỏ duyệt | Không có đơn trực tiếp hoặc ràng buộc kế thừa khác | Bản đã gửi không bị viết lại; rút bản khả dụng và lập revision mới |
| Tạo đơn trực tiếp | Bản hợp lệ, chưa chuyển đơn; có xác nhận thương mại | Gắn nguồn và khóa chống chuyển lần hai trong transaction |
| Đóng | Có quyền và lý do | Chặn phát sinh kế thừa mới, không xóa đơn đã có |
| Bỏ đóng | Được cấp quyền, còn điều kiện sử dụng | Giữ quan hệ đã dùng; không làm mới hạn và không tạo lại quyền chuyển đơn |

Ràng buộc với hợp đồng đã kế thừa là bổ sung bảo toàn dữ liệu VYGO: dù FAST không đổi sang “Chuyển đơn hàng” ở nhánh này, không cho thay đổi âm thầm bản mà hợp đồng đã tham chiếu.

### 5.4 Hiệu lực và chấp nhận

- Lưu thời điểm hết hạn và múi giờ; nếu chỉ nhập ngày thì UI phải hiển thị quy tắc hết ngày tại múi giờ doanh nghiệp phát hành.
- BE kiểm tra giờ hiện tại khi phát hành/chấp nhận/tạo nguồn. Bỏ đóng hoặc đổi đồng hồ máy khách không làm báo giá có hiệu lực lại.
- Buyer thay đổi lượng/giá/địa chỉ có ảnh hưởng điều kiện thì đó là đề nghị điều chỉnh, chưa phải chấp nhận nguyên bản.
- Thiết kế đề xuất: Buyer xác nhận đúng snapshot, điều khoản và thẩm quyền; hệ thống tạo bản chốt/đơn nháp có liên kết. Thời điểm phát sinh ràng buộc thương mại phải thống nhất với điều khoản giao dịch trước khi bật chức năng này.

## 6. Phê duyệt nội bộ

Mỗi lần trình tạo `ApprovalInstance` có snapshot quy tắc, tổng giá trị, tiền tệ đánh giá hạn mức và revision. Sửa cấu hình sau đó không âm thầm thay người duyệt đang xử lý; chuyển tuyến phải có quyền và sự kiện riêng.

VYGO quy định:

1. Tuyến tuần tự hoàn thành cấp trước mới mở cấp sau.
2. Tuyến song song có `All` hoặc `Any` rõ ràng. Mặc định thiết kế là `All`; đây chưa phải kết luận về cấu hình FAST cụ thể.
3. Quyết định chỉ có hiệu lực với đúng nhiệm vụ, vòng duyệt và phiên bản. Liên kết email cũ không thể duyệt vòng mới.
4. Trả sửa/hủy vòng vô hiệu hóa nhiệm vụ còn lại; quyết định cũ giữ lịch sử.
5. Khi duyệt hàng loạt, kiểm tra từng phiếu; báo kết quả thành công/thất bại từng dòng. Không trả thông báo thành công chung khi chỉ một phần đạt.
6. V1 không sửa giá ngay trong lúc đang duyệt. Trả người lập để sửa và trình lại; khả năng sửa có kiểm soát là mục mở rộng riêng.
7. Gửi thông báo sau khi commit; email lỗi không rollback phê duyệt. Outbox gửi lại có chống trùng.

## 7. Kế thừa báo giá, hợp đồng và đơn hàng

### 7.1 Quan hệ nguồn được chọn

| Tuyến | Quy tắc VYGO theo căn cứ F01/F02/F09 |
| --- | --- |
| Báo giá → đơn trực tiếp | Một báo giá gốc, tính trên toàn bộ revision, chỉ được dùng trong một đơn trực tiếp hoạt động; đơn lưu chính xác revision đã chọn và có thể chọn một phần dòng/lượng |
| Nhiều báo giá → một đơn | Cùng hai pháp nhân, tiền tệ và điều kiện tương thích; mỗi nguồn được đánh dấu đã dùng khi lưu thành công |
| Báo giá → hợp đồng | Có thể nhiều hợp đồng; phải theo dõi phân bổ theo bản điều kiện, tránh cam kết lượng mâu thuẫn |
| Hợp đồng → đơn | Một hợp đồng có nhiều đơn; kiểm soát khối lượng/giá trị tối đa nếu hợp đồng có giới hạn |
| Đơn → giao/xuất/hóa đơn | Nhiều lần theo lượng còn được thực hiện, có liên kết dòng |

Phần chưa đặt của báo giá trực tiếp không tự trở thành nguồn cho đơn thứ hai. Nếu cần nhiều đơn theo lịch, dùng hợp đồng khung. Hủy một đơn nháp đã lấy nguồn chỉ giải phóng nguồn bằng thao tác hủy có giao dịch và lịch sử, không DELETE ngầm. Đơn đã xác nhận hoặc có chứng từ sau không giải phóng nguồn tự động; phải xử lý sửa đổi có kiểm soát.

### 7.2 Cửa sổ lấy dữ liệu

Lọc cùng đối tác, trạng thái khả dụng, hiệu lực và quyền. Hiển thị phiếu nguồn, revision, dòng nguồn, lượng gốc, lượng đã dùng, lượng khả dụng, lượng chọn. BE luôn kiểm tra lại khi lưu; màn hình chọn không phải cơ chế giữ chỗ. Lưu đơn nháp tạo reservation có chủ sở hữu; có thao tác giải phóng rõ, không tự hết hạn làm mất nguồn của đơn còn hoạt động.

Đổi đối tác hoặc tiền tệ sau khi đã lấy nguồn phải xóa/tạo lại lựa chọn có xác nhận; không giữ dòng nguồn cũ dưới đầu phiếu mới.

### 7.3 Đơn hàng và hợp đồng

Đơn lưu snapshot hàng, quy cách, lượng, đơn giá, thuế, chiết khấu, phí, giao và thanh toán. Duyệt nội bộ Buyer/Seller độc lập; bản điều kiện giao dịch chỉ có hiệu lực thực hiện sau các xác nhận bắt buộc đã cấu hình. Không dùng trạng thái nội bộ của một bên để kết luận bên kia đã đồng ý.

Trạng thái hiển thị theo FAST: Lập, Chờ duyệt, Đã duyệt, Treo, Đang xuất, Hoàn thành xuất, Đóng. VYGO lưu thêm tiến độ giao/nhận/nghiệm thu, hóa đơn, thanh toán và tranh chấp riêng. “Hoàn thành xuất” không được đổi nhãn thành “Đã thanh toán”.

Hợp đồng giữ ngày ký, hiệu lực, điều khoản, tổng lượng/giá trị, đơn con và lượng/giá trị còn lại. Hợp đồng không có lượng cam kết phải ghi rõ; không áp dụng phép trừ lượng như hợp đồng có trần. Mã giao dịch 1/2 có thể hiển thị cho người dùng quen FAST, nhưng loại thực thể và các quy tắc phải phân biệt được.

## 8. Giá, chiết khấu, thuế và làm tròn

### 8.1 Quyết định giá

Ưu tiên giá theo chính sách xác định, lưu `PricePolicyVersion`, đơn vị, tiền tệ và ngày tra cứu. Nếu nhiều chính sách ngang ưu tiên, yêu cầu chọn rõ; không chọn tùy theo thứ tự database. Sửa giá thủ công cần quyền và lý do khi vượt ngưỡng. Giá 0 chỉ hợp lệ với loại dòng miễn phí được khai báo rõ.

Theo F06, lượng đặt khác có thể đổi mức chiết khấu. VYGO phải hiển thị phần thay đổi và yêu cầu xác nhận lại trước khi chốt; không lấy cớ “tính lại” để tự sửa giá Buyer đã xác nhận. Đơn đã chốt thay đổi chính sách sau này không tự cập nhật.

### 8.2 Công thức V1 được đề xuất

Phạm vi V1: giá chưa thuế, một chiết khấu dòng bằng tỷ lệ hoặc số tiền; một chiết khấu toàn phiếu phân bổ; phí riêng. Các chính sách bộ/hàng tặng/tích lũy thuộc bước sau với đặc tả riêng, không giả lập như đã hỗ trợ FAST đầy đủ.

```text
Tiền gộp dòng = Round(Số lượng × Đơn giá)
CK dòng = Round(Tiền gộp dòng × Tỷ lệ / 100), hoặc số tiền được nhập
Tiền sau CK dòng = Tiền gộp dòng − CK dòng
CK phiếu phân bổ theo tỷ trọng tiền sau CK của các dòng đủ điều kiện
Giá trị tính thuế dòng = Tiền sau CK dòng − CK phiếu phân bổ
Thuế dòng = Round(Giá trị tính thuế dòng × Thuế suất / 100), khi áp dụng
Tổng thanh toán = Tổng giá trị sau CK + Tổng thuế + Tổng phí phải trả đã tính thuế phù hợp
```

Đây là công thức phạm vi V1, không phải khẳng định mọi chính sách thuế/chiết khấu FAST dùng công thức này. Phí chịu thuế phải có mã và xử lý thuế riêng; phí nội bộ không cộng vào tiền Buyer trả. Không trừ chiết khấu hai lần. Mã không chịu/không kê khai không được thay bằng thuế suất 0%.

Đề xuất lưu tiền/đơn giá bằng decimal, lượng 6 số lẻ, đơn giá 6 số lẻ; giới hạn thực tế phải tính theo sản lượng lớn nhất và SQL precision. Làm tròn tiền theo tiền tệ, dùng một thuật toán server có phiên bản; tổng phiếu là tổng dòng đã làm tròn. Phần dư phân bổ đưa vào dòng đủ điều kiện cuối cùng theo thứ tự ổn định. FE chỉ xem trước và hiển thị kết quả BE, không quyết toán bằng số thực JavaScript.

### 8.3 Bộ số để đối chiếu thuật toán

Chính sách làm tròn đề xuất V1: half-up cho số tiền không âm; VND 0 số lẻ. Hai dòng có tiền gộp 1.000.000 và 500.000 VND; dòng đầu CK 10% thành 900.000. CK phiếu 100.000 phân bổ 64.286 và 35.714. Giá trị sau CK là 835.714 và 464.286, tổng 1.300.000. Nếu cấu hình kiểm thử có thuế suất 10% cho cả hai dòng thì thuế là 83.571 và 46.429; tổng phải trả 1.430.000. Đây là dữ liệu kiểm thử toán học, không phải mức thuế mặc định của nông sản.

Khi xuất hóa đơn nhiều đợt, phân bổ từ giá trị đơn đã chốt, đợt cuối nhận phần dư. Hoàn/trả dùng chứng từ đối ứng liên kết, không nhập lượng âm tùy ý trên đơn gốc.

## 9. Giao hàng, kho, nhận hàng

- Có thể lập phiếu giao từ đơn đã đủ điều kiện thực hiện; mỗi dòng tham chiếu dòng đơn. Lịch giao dự kiến khác sự kiện xuất/giao thực tế.
- Phiếu giao không tự giảm kho. Chỉ phiếu xuất đã ghi nhận hoặc sự kiện ERP có trách nhiệm kho mới tạo biến động; khóa chống ghi nhận hai lần.
- Đợt nhận có số lượng nhận, lượng được chấp nhận, không đạt và đang chờ kiểm tra. Tổng các kết quả không vượt lượng nhận.
- Nông sản lưu khối lượng tịnh/tổng, đơn vị cân, lô/niên vụ, quy cách và kết quả kiểm tra khi cần. Dung sai theo hợp đồng; mặc định không cho vượt lượng.
- Mỗi tiến độ có công thức riêng: lượng còn xuất dựa trên phân bổ xuất; lượng còn nhận dựa trên giao; lượng còn nghiệm thu dựa trên nhận. Không dùng một biến `remaining` cho cả ba.
- Lượng đặt = lượng thực hiện theo cam kết + lượng đóng còn lại, sau các điều chỉnh được phê duyệt. Hàng trả không tự tăng lại quyền giao nếu hai bên chưa chọn thay thế/hoàn tiền.
- Kho không đủ thì chặn ghi xuất trong chế độ kho VYGO. Chế độ ERP chỉ báo “chưa xác nhận tồn” khi chưa có dữ liệu; không báo đủ kho từ số giả.

## 10. Hóa đơn, thu tiền và công nợ

Hóa đơn thương mại, pro forma và hóa đơn điện tử thuế là các loại khác nhau. Lưu loại, đơn vị phát hành, ký hiệu/số, ngày, tiền tệ, giá trị, dòng nguồn, trạng thái nhà cung cấp và tài liệu private. File PDF tải lên không tự đồng nghĩa đã phát hành hóa đơn điện tử hợp lệ.

Đề xuất giai đoạn ERP: chỉ lưu tham chiếu/nhận kết quả nhà cung cấp, không tự tạo số hóa đơn chính thức hoặc “chuyển sổ cái”. Callback trùng hoặc đến sai thứ tự phải được xử lý theo external ID/version; một thông báo cũ không làm hóa đơn đã hủy trở thành đã phát hành.

Thu tiền gồm đề nghị/khai báo, bằng chứng, xác nhận và phân bổ. Buyer tải biên lai chỉ tạo “Chờ đối chiếu”; người có quyền hoặc nguồn ngân hàng/ERP xác nhận mới ghi nhận “Đã nhận”. Một khoản thu có thể phân bổ nhiều hóa đơn; một hóa đơn nhận nhiều khoản thu. Tổng phân bổ không vượt khoản thu hay dư còn phải thu. Đặt cọc chưa có hóa đơn lưu như số chưa phân bổ, không trừ lần nữa khi phân bổ.

Đa tiền tệ phải có tỷ giá và chênh lệch được ghi rõ; V1 chặn phân bổ chéo tiền nếu chưa có đặc tả. Khoản thu hủy/hoàn là sự kiện đối ứng. Không xóa chứng cứ và không coi thu hồi hóa đơn là tự hoàn tiền.

VYGO chỉ hiển thị công nợ của các chứng từ mình quản lý hoặc bản đồng bộ có dấu thời gian/phạm vi. Nếu thiếu số đầu kỳ và giao dịch ngoài nền tảng, không dùng số này để kết luận khách đã vượt hạn mức toàn doanh nghiệp. Chức năng tự treo theo tín dụng chỉ mở khi nguồn dữ liệu và công thức tính exposure được xác nhận.

## 11. Treo, đóng, hủy và điều chỉnh

| Thao tác | VYGO quy định |
| --- | --- |
| Treo | Lưu nhiều lý do độc lập: công nợ, tranh chấp, điều kiện giao, đình chỉ; chặn phát sinh mới theo loại lý do |
| Bỏ treo | Có quyền, có lý do và đúng phạm vi; xử lý một lý do không xóa các lý do còn lại |
| Đóng | Ngừng phát sinh tiếp; ghi lý do, phần lượng/giá trị còn lại và trạng thái trước đóng |
| Bỏ đóng | Kiểm tra lại hiệu lực, quyền, tranh chấp, nguồn; tính lại tiến độ từ chứng từ thực tế, không phục hồi mù chuỗi trạng thái cũ |
| Hủy nháp | Giải phóng reservation nếu có; giữ log và số phiếu đã cấp, không tái dùng số |
| Hủy đã phát hành | Rút/điều chỉnh theo luồng có thông báo; không xóa snapshot đối tác đã nhận |
| Sửa có chứng từ sau | Chặn sửa/bỏ duyệt trực tiếp; lập phụ lục, bản sửa đổi hoặc chứng từ đối ứng theo trường hợp |

Đóng đơn còn thiếu hàng cần thỏa thuận đóng phần còn lại nếu đã có cam kết hai bên. Đóng nội bộ không tự xóa nghĩa vụ hoặc công nợ. Khi có tranh chấp, trạng thái “Hoàn tất giao dịch” bị chặn cho đến kết quả xử lý phù hợp.

## 12. Dữ liệu và hợp đồng API cần thiết kế

### 12.1 Thực thể đề xuất

| Nhóm | Thực thể |
| --- | --- |
| Tổ chức/quyền | Organization, OrganizationMember, BusinessUnit, PermissionGrant |
| Danh mục | CounterpartyMapping, ItemMapping, UnitConversion, Warehouse, Lot, PricePolicyVersion, TaxTreatment |
| Nhu cầu | Rfq, RfqRevision, RfqLine, RfqRecipient, ConversationMessage |
| Báo giá | Quotation, QuotationRevision, QuotationLine, QuotationPublication, CommercialDecision |
| Hợp đồng/đơn | FrameworkContract, ContractLine, TradeOrder, TradeOrderLine, SourceAllocation |
| Duyệt | ApprovalPolicyVersion, ApprovalInstance, ApprovalStep, ApprovalDecision, Delegation |
| Thực hiện | Delivery, DeliveryLine, GoodsIssue/ExternalGoodsIssue, Receipt, InspectionResult |
| Tài chính tham chiếu | InvoiceReference, InvoiceLineAllocation, Payment, PaymentAllocation, RefundReference |
| Kiểm soát | Hold, CloseEvent, DocumentAttachment, AuditEvent, OutboxMessage, IntegrationInbox |

Đây là mô hình khái niệm, chưa chốt số bảng. Mỗi dòng có ID ổn định, nguồn gồm document/revision/line. Số thứ tự hiển thị không dùng làm khóa. Snapshot điều khoản tách khỏi FK catalog. Liên kết quan trọng là cột/quan hệ có ràng buộc, không chỉ nhúng trong message hoặc JSON tự do.

### 12.2 Quy tắc server

- Gửi lệnh rõ `submit`, `approve`, `publish`, `accept`, `convert`, `hold`, `release`, `close`, `reopen`; không cho client PATCH trạng thái tùy ý.
- Mỗi mutation cần version, idempotency key, kiểm tra quyền tổ chức, trạng thái, nguồn và điều kiện kinh doanh. Payload khác cùng key trả conflict.
- Kiểm tra hạn mức nguồn và ghi allocation trong cùng transaction; có unique constraint theo QuotationId gốc chống hai đơn hoạt động tiêu thụ cùng báo giá trực tiếp. Không chỉ unique theo revision vì tạo revision mới không được làm mất giới hạn nguồn.
- Thực hiện tương tự cho lượng kho, hạn mức hợp đồng, hóa đơn, phân bổ tiền. Không chỉ kiểm tra trước rồi ghi ở transaction khác.
- API trả `allowedActions` và lý do chặn theo phiên; khi thao tác vẫn phải kiểm tra lại. FE không suy quyền từ nhãn trạng thái.
- Audit ghi actor, tổ chức, quyền/ủy quyền, thời điểm server, hành động, phiên bản trước/sau, lý do và correlation ID. Không cho tài khoản ứng dụng sửa/xóa quyết định cũ.
- Tệp nội bộ và tệp chia sẻ phân loại riêng; kiểm tra quyền cả lúc tải xuống. Chọn “In/Gửi” phải biết bản nội bộ hay bản đối tác.
- Outbox/inbox hỗ trợ retry và đối soát; nguồn ngoài không được tự ghi đè snapshot thương mại đã chốt.

## 13. Tương thích VYGO hiện tại

Căn cứ rà soát code ngày lập tài liệu:

| File hiện có | Thực trạng | Việc cần làm |
| --- | --- | --- |
| `VYGO_FE/src/features/trade/pages/RfqsPage.tsx` | Điều kiện giao/tiền/thanh toán ghép vào message | Thêm DTO cấu trúc; giữ message cũ nguyên văn, không parse đoán rồi coi đã xác nhận |
| `VYGO_BE/VYGO_BE/Features/Trade/Contracts/TradeContracts.cs` | CreateRfq chủ yếu có seller, items, message | Thêm API nghiệp vụ mới, không nhét giá/đơn vào RfqActionRequest |
| `VYGO_BE/VYGO_BE/Features/Trade/Models/TradeModels.cs` | RFQ một Seller, lịch sử sự kiện | Giữ tương thích; thêm thực thể riêng, chuẩn bị tổ chức và nhân sự |
| `VYGO_BE/VYGO_BE/Features/Trade/Services/TradeService.cs` | Có ConfirmFulfillment từ Responded/Closed | Giữ dưới nhãn lịch sử cũ; giao dịch mới hoàn tất theo đơn và đợt nhận |
| `VYGO_BE/VYGO_BE/Features/Catalog/Services/ProductExperienceService.cs` | Điều kiện review dựa RFQ Completed | Thêm căn cứ Order/Receipt; giữ review cũ với loại bằng chứng cũ, không nâng thành mua hàng đã kiểm chứng |

Không chuyển RFQ cũ thành báo giá/đơn tự động. Backfill trường chỉ có dữ liệu chắc chắn; còn lại null và cờ legacy. Không thay vai trò/xác minh L0–L3 bằng quyền duyệt thương mại. Khả năng chat/mẫu cũ tiếp tục có đường truy cập.

## 14. Kế hoạch triển khai theo phụ thuộc

| Giai đoạn | Phạm vi cần hoàn thành | Điều kiện chuyển bước |
| --- | --- | --- |
| A — Nền dữ liệu | Tổ chức/quyền, danh mục, số phiếu, audit, tiền, nguồn | Test cách ly, unique số, tính tiền và đồng thời đạt |
| B — RFQ/báo giá | RFQ cấu trúc, revision, duyệt, phát hành, phản hồi Buyer, FE theo FAST | Bản phát hành bất biến; Buyer không lộ dữ liệu nội bộ |
| C — Hợp đồng/đơn | Hai tuyến nguồn, duyệt, xác nhận, khóa và phân bổ | Chống chuyển trùng; phần lượng/chiết khấu đúng |
| D — Thực hiện | Giao/nhận/kiểm định, xuất tham chiếu hoặc kho thực, treo, đóng | Tiến độ dòng nhất quán; không ghi kho hai lần |
| E — Tài chính | Hóa đơn tham chiếu, khoản thu, phân bổ, hoàn/điều chỉnh, ERP | Đối soát và retry không tạo trùng; nguồn trách nhiệm rõ |
| F — Mở rộng | Giá nhiều bậc, bộ/hàng tặng/chiết khấu kỳ, nhiều cấp nâng cao, báo cáo | Đặc tả và bộ số riêng cho từng chính sách |

Không ghép giao diện hoàn chỉnh vào API giả rồi coi là triển khai nghiệp vụ. Mỗi giai đoạn cần API thật, dữ liệu thật, lỗi/thử lại và nghiệm thu tại [tài liệu 04](FAST-SALES-04-ACCEPTANCE.md).

## 15. Các quyết định cần xác nhận trước phần code phụ thuộc

| Mã | Cần xác nhận | Phương án đã chuẩn bị |
| --- | --- | --- |
| D01 | VYGO làm kho/kế toán đến mức nào? | Giai đoạn đầu liên kết ERP; giữ đầy đủ chuỗi chứng từ tham chiếu |
| D02 | Chấp nhận online tạo ràng buộc ở mốc nào, ai có quyền đại diện? | Xác nhận đúng snapshot; điều khoản thương mại phải được chốt trước mở accept thực tế |
| D03 | Mỗi doanh nghiệp có nhiều nhân sự và chi nhánh ngay đợt đầu không? | Schema có Organization/Member; một chủ sở hữu là cấu hình đơn giản, không bỏ nền tổ chức |
| D04 | Giới hạn một báo giá → một đơn theo F02 có khớp cấu hình FAST đang dùng không? | Dùng F02 làm mặc định; nhiều đơn đi qua hợp đồng khung |
| D05 | Song song All/Any, quyền treo/bỏ treo thực tế? | Mặc định All, quyền riêng; chưa gọi là sao chép chính xác cấu hình FAST |
| D06 | Các loại chiết khấu cần có ngay và quy tắc thuế áp dụng? | V1 chỉ bộ công thức mục 8; chuẩn bị mở rộng, cần bộ số kiểm thử thực tế |
| D07 | Chế độ tiền tệ, tỷ giá, độ chính xác và đơn vị cân? | Bộ mặc định mục 8; rà soát giá trị cực đại trước migration |
| D08 | Mức độ giống FAST của các màn chưa có ảnh? | Dùng đặc tả FE làm bản đề xuất; đối chiếu bổ sung trước nghiệm thu pixel |

Các điểm này là phạm vi cấu hình/thương mại chưa được người dùng lựa chọn, không phải yêu cầu xin phép lại cho việc viết tài liệu. Chỉ code phần phụ thuộc sau khi quyết định tương ứng có kết luận được ghi lại.
