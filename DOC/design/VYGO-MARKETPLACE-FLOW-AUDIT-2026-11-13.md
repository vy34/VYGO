# Rà soát luồng VYGO theo mô hình sàn B2B

**Cập nhật sau khi chủ dự án đồng ý triển khai:** [biên bản và hướng dẫn bản mới](../verification/MARKETPLACE-ORDER-EXPERIENCE-2026-11-13.md). Bảng hiện trạng dưới đây là căn cứ rà soát trước đợt code; không dùng nó để xác định các thiếu sót đã được sửa là vẫn chưa có.

Ngày 13/11/2026. Căn cứ: yêu cầu rà soát hiện trạng và đề xuất bỏ gửi mẫu của chủ dự án; [mô hình dòng tiền/hoa hồng đã chốt](VYGO-MARKETPLACE-PRINCIPLES.md).

Đây là báo cáo rà code FE/BE, đối chiếu tài liệu và kiểm thử hiện có. Các mục đề xuất dưới đây **chưa được triển khai bởi đợt rà soát này**. Không xóa dữ liệu mẫu cũ, không sửa trạng thái đơn hoặc chính sách phí của doanh nghiệp trong đợt này.

## 1. Kết luận

VYGO đã có nền giao dịch chạy được: RFQ có phiên bản, báo giá, duyệt và phát hành, hợp đồng/đơn, giao nhận, thu/hoàn tiền, vụ việc và hoa hồng. Tuy nhiên chưa nên coi toàn bộ luồng là một trải nghiệm sàn hoàn thiện. Những phần còn lệch mục tiêu lớn nhất là Buyer chưa chủ động đặt đơn, thanh toán/hoàn tất phụ thuộc hóa đơn và quá nhiều chứng từ nội bộ được đưa lên menu chính.

Ưu tiên chuyển trọng tâm từ **chứng từ của doanh nghiệp** sang **đơn hàng trên sàn**. Không viết lại các kiểm soát tiền/lượng, snapshot, phân quyền và chống ghi trùng đang có chỉ để đổi giao diện.

Đề xuất bỏ quy trình gửi mẫu riêng khỏi phiên bản chính. Giữ việc mô tả yêu cầu chất lượng, chứng nhận, kiểm nghiệm và trao đổi kỹ thuật trong RFQ/đơn, không bắt người dùng đi một nhánh giao dịch mẫu riêng.

## 2. Hiện trạng từng luồng

| Luồng | Đã có thực tế | Còn thiếu/lệch hướng | Hướng xử lý |
| --- | --- | --- | --- |
| Tài khoản, hồ sơ, xác minh | Buyer/Seller/Admin; hồ sơ, catalog và xác minh được tách khỏi quyền thương mại | Onboarding/nhu cầu nhiều trường; cần phân biệt dữ liệu bắt buộc để giao dịch với dữ liệu gợi ý nguồn cung | Giữ nền, cho bổ sung dần; không bắt khai nghiệp vụ kế toán để mua bán |
| Tìm sản phẩm/NCC, matching | Catalog công khai; tìm nguồn và matching theo nhu cầu; có cảnh báo thông tin tự khai | Quyền Member hiện là demo; chưa phải luồng thu tiền gói thật | Giữ tìm nguồn; không trình bày Member demo như doanh thu đã vận hành |
| RFQ | Nháp, gửi, sửa phiên bản, tệp, trao đổi; nháp không lộ cho Seller | Một RFQ một Seller; chưa có bảng so sánh nhiều nhà cung cấp; hạn nhận báo giá chưa được áp dụng xuyên suốt khi Seller tạo/gửi báo giá | Giữ một Seller cho bản đầu; làm deadline và thông báo trước khi mở rộng nhiều Seller |
| Báo giá | Giá/thuế/CK/phí, snapshot, thời hạn; duyệt nội bộ khác với phát hành và chấp nhận của Buyer | Mọi doanh nghiệp phải đi qua nhiều bước duyệt; Buyer chấp nhận báo giá rồi lại chờ Seller tạo đơn | Giữ kiểm soát; duyệt nội bộ tùy cấu hình; đưa “Đặt hàng từ báo giá” thành hành động chính |
| Đặt hàng | Seller lập từ báo giá/hợp đồng; lấy một phần lượng hoặc gom nguồn tương thích; chống dùng trùng nguồn | Buyer chưa được tạo Order trong service; chưa phải luồng Buyer chủ động đặt hàng | Thêm lệnh Buyer đặt hàng, Seller xác nhận; giữ đúng revision/giá/điều khoản và chống nhấp đúp |
| Hợp đồng khung | Một hợp đồng chia nhiều đơn; lượng nháp giữ nguồn | Không cần cho mọi giao dịch | Đưa vào lựa chọn nâng cao, giữ dữ liệu và khả năng đặt theo đợt |
| Giao/nhận | Giao theo đợt, nhận, đạt/không đạt, kiểm tra bổ sung | UI biểu diễn bằng chứng từ; chưa có trải nghiệm một trang theo dõi đơn; thông tin vận chuyển/POD còn hạn chế | Một timeline đơn, thao tác giao/nhận rõ ràng, thêm chứng cứ và thông tin vận chuyển phù hợp |
| Tiền hàng | Buyer khai, Seller xác nhận; cọc, nhiều lần thu, nhiều hóa đơn, hoàn có đối ứng | Payment thông thường bắt nguồn Invoice; người dùng phải hiểu phân bổ hóa đơn | Thu/hoàn trực tiếp theo đơn; hóa đơn là tệp/tham chiếu bổ sung |
| Hoàn tất | Hai bên đồng ý trên cùng dữ liệu, không còn vướng hàng/tiền/vụ việc | Bắt lượng hóa đơn khớp giao; hàng trả phải có Credit theo Invoice | Hoàn tất theo nghĩa vụ giao nhận/tiền và vụ việc; không bắt hóa đơn kế toán |
| Đóng/hủy/điều chỉnh | Giữ lượng đóng riêng; có lý do và đồng ý hai bên; không xóa tiền/hàng cũ | Nhãn “Close” và trạng thái chung khó hiểu; thiếu hành động hủy đơn/hủy phần còn lại theo ngôn ngữ người dùng | Giữ backend kiểm soát, đổi thành yêu cầu hủy/điều chỉnh rõ tác động |
| Khiếu nại | Mở vụ việc, treo độc lập, bằng chứng, đề xuất và bên còn lại chấp nhận | Admin chủ yếu giám sát; chưa có hàng đợi vụ việc, phân công và công cụ hòa giải của sàn | Bổ sung hồ sơ xử lý sàn, không cấp Admin quyền đóng vai Buyer/Seller |
| Đánh giá | Giao dịch mới cần CompletedAt và lượng đạt; không lấy mẫu làm bằng chứng mua hàng | Trải nghiệm phụ thuộc điều kiện hoàn tất đang quá thiên hóa đơn | Giữ căn cứ giao dịch; cập nhật cùng luồng hoàn tất mới |
| Admin theo dõi đơn | Danh sách/chi tiết đơn đã chốt; đối tác, hàng/tiền, vụ việc, lịch sử chia sẻ | Chưa có phễu RFQ→báo giá→đơn; thiếu dashboard tổng hợp, lọc thời gian/Seller theo ID, cảnh báo và export | Tách màn vận hành giao dịch và màn doanh thu/hoa hồng |
| Hoa hồng | Tỷ lệ theo đơn, Seller chấp nhận; thực thu sau hoàn, cọc không tính trùng, lịch sử điều chỉnh, thu phí riêng | Có thể có đơn không có tỷ lệ; phí theo từng đơn, chưa có kỳ hạn thu/statement/thu gộp/hoàn phí dư | Bổ sung kiểm soát chính sách trước đơn mới và vận hành đối soát theo kỳ |
| Gửi mẫu | Route, nút sản phẩm/NCC, picker, RFQ Kind=Sample, dữ liệu catalog và nhu cầu | Là nhánh riêng không đi vào Order; phân tán trải nghiệm và không tạo đầy đủ căn cứ doanh thu | Bỏ tạo mới/menu trong bản chính; giữ lịch sử và yêu cầu chất lượng chung |

## 3. Những điểm cần sửa ưu tiên cao

### A01 — Buyer chưa có bước đặt hàng đầy đủ

`SalesService.Actions` chỉ cấp Create:Order trong nhánh `internalUser`; `SaveAsync` cho phép Buyer tạo Receipt/Inspection/Payment/Advance/Return, không có Order. Luồng kiểm thử hiện cũng do Seller tạo đơn rồi Buyer chấp nhận.

Tác động: Buyer chọn được báo giá nhưng chưa hoàn tất hành động mua hàng; phụ thuộc Seller mở đơn thủ công.

Đề xuất: Buyer chọn báo giá/đúng revision, lượng, địa chỉ và lịch giao → xem lại tổng tiền/điều kiện → gửi đặt hàng → Seller xác nhận hoặc đề xuất sửa. Nếu Seller sửa điều kiện, Buyer phải chấp nhận lại. Không tự sửa giá trên bản đã đồng ý. Đơn nhiều Seller phải tách theo Seller; không gom tiền tệ/đối tác tùy tiện.

### A02 — Tiền hàng và hoàn tất còn bị khóa bởi hóa đơn

`SalesSettlementService.CheckCashSource` yêu cầu Payment lấy nguồn Invoice; `SetAllocations` tự gắn Payment vào Invoice. `SalesCompletionService.FlowAsync` thêm INVOICE_QUANTITY_PENDING và RETURN_CREDIT_PENDING.

Tác động: Buyer đã nhận hàng và Seller đã nhận tiền nhưng đơn vẫn không hoàn tất nếu chưa đi các chứng từ kế toán.

Đề xuất: tiền hàng lấy Order làm nguồn chính; chia đợt theo đơn, giữ chống thu/hoàn trùng và phân bổ tiền đúng đơn. Invoice/Issue/Credit trở thành đối soát tùy chọn. Không chỉ xóa blocker: phải thay đồng bộ cách tính nghĩa vụ tiền hàng, lượng trả, hoàn và căn cứ hoa hồng, nếu không sẽ tạo đơn hoàn tất giả hoặc đếm tiền hai lần.

### A03 — Khoảng trống chính sách hoa hồng

`MarketplaceCommissionService.SnapshotCommission` chỉ tạo account nếu tìm thấy policy đã chấp nhận, không chặn đơn khi thiếu. `SalesService` vẫn trình/chốt đơn bình thường. Panel chỉ cảnh báo chưa áp dụng.

Tác động: giao dịch có thực thu nhưng không phát sinh phí vì chưa có tỷ lệ; không thể coi đây chỉ là vấn đề giao diện.

Đề xuất: đơn mới phải có policy hợp lệ Seller đã chấp nhận trước thời điểm xác lập cam kết; ngoại lệ miễn phí cần mức 0% rõ ràng và lý do. Chọn chính sách tại mốc Seller cam kết bán, không lệ thuộc bước duyệt nội bộ bắt buộc. Đơn lịch sử thiếu policy vào danh sách đối soát riêng; không tự gán tỷ lệ/hồi tố vào dữ liệu cũ.

### A04 — Hai chỉ tiêu “đã thu” đang khác căn cứ

`MarketplaceService.OrderAsync` trả ConfirmedPaid từ tổng `Balance(invoice).Paid`. `MarketplaceCommissionService.CollectedForOrder` cộng cọc thực thu ngay cả khi chưa phân bổ hóa đơn.

Ví dụ từ logic hiện tại: cọc đã xác nhận 4.000, chưa hóa đơn/phân bổ → phần tiền đối soát hóa đơn có thể là 0; panel hoa hồng hiển thị thực thu 4.000. Việc khác căn cứ có thể hợp lệ, nhưng nhãn Admin hiện chưa diễn giải đủ và thiếu một tổng thực thu thống nhất.

Đề xuất một bộ chỉ tiêu dùng chung: giá trị đơn; Buyer đã khai thanh toán; Seller đã xác nhận nhận; đã hoàn; thực thu sau hoàn; phần chưa phân bổ; còn phải trả theo đơn; hoa hồng phát sinh; phí Seller đã trả/còn thiếu/trả dư. Tiền hàng và phí sàn là hai trục độc lập. Đơn hoàn tất mua bán không đồng nghĩa Seller đã hết nợ phí sàn.

### A05 — Vận hành thu phí chưa trọn vòng

Hiện có khoản phí trả dư nhưng chưa có thu gộp, statement theo kỳ, hạn trả, nhắc nợ, đề nghị đối soát hoặc hoàn/cấn trừ phí. Tỷ lệ cấu hình được; chưa có ý nghĩa ngân hàng tự xác thực giao dịch.

Đề xuất: kỳ đối soát theo Seller/nguyên tệ; danh sách đơn và phát sinh/hoàn; khóa số liệu của bản đối soát; hạn trả; Seller phản hồi; Admin xác nhận tiền phí thực nhận; xử lý điều chỉnh vào kỳ tiếp theo; hoàn/cấn trừ có đối ứng. Phần thu phí là thu riêng từ Seller, không khấu trừ tiền Buyer mà VYGO không giữ.

### A06 — Quy tắc deadline và thông báo còn thiếu

Hạn nhận báo giá hiện được kiểm tra khi tạo/gửi RFQ; chưa thấy kiểm tra tương ứng khi Seller lập/phát hành báo giá. Chưa có outbox/thông báo đã đọc xuyên suốt RFQ, báo giá, đơn và phí.

Đề xuất phân biệt hết hạn nhận báo giá với hết hiệu lực một báo giá đã gửi. Đóng nhận mới không vô hiệu báo giá còn hạn đã gửi. Thêm thông báo trên sàn trước, email có retry sau; phát hành trên sàn không đồng nghĩa email đã gửi thành công.

## 4. Phần nên giữ, ẩn hoặc bỏ

| Quyết định | Phần |
| --- | --- |
| Giữ ở lõi | RFQ, báo giá, đặt đơn, giao/nhận, thanh toán theo đơn, hoàn tiền, vụ việc, đánh giá, phí sàn, Admin theo dõi |
| Giữ cơ chế kỹ thuật | Phiên bản/snapshot, kiểm tra server, phân quyền, chống retry, khóa lượng/tiền nguồn, audit, tệp riêng/chia sẻ, không xóa giao dịch đã phát sinh |
| Tùy chọn/nâng cao | Hợp đồng khung, duyệt nhiều cấp, kiểm định tách phiếu, nhập tham chiếu hóa đơn/kho, gom nguồn nâng cao |
| Bỏ khỏi đường đi bắt buộc | Hóa đơn trước thanh toán/hoàn tất, phiếu xuất/điều chỉnh kế toán trong thao tác của Buyer, tỷ giá VND bắt buộc chỉ để giao dịch cùng nguyên tệ |
| Bỏ khỏi bản chính | Luồng gửi mẫu riêng, menu mẫu, picker và nút tạo yêu cầu mẫu |
| Không mở rộng thành mục tiêu VYGO | Sổ kho/giá vốn/bút toán/khai thuế/pricebook ERP toàn diện; ví/ký quỹ khi dòng tiền thực tế vẫn Buyer→Seller |
| Chỉ giữ trong demo hoặc cấu hình riêng | Tự kích hoạt Member mô phỏng 30 ngày; không coi đây là luồng thu gói thật |

Thuế/chiết khấu/phí giao hàng trên đề nghị mua bán vẫn là dữ liệu thương mại cần minh bạch. Việc bỏ kế toán bắt buộc không có nghĩa bỏ tổng tiền và điều kiện mua bán.

## 5. Đề xuất bỏ gửi mẫu an toàn

Luồng mẫu hiện có tại `WorkspaceNavigation`, route `/buyer/samples`, nút trong ProductDetailPage/SupplierDetailPage, SupplierSamplePicker, tham số `kind=Sample`, RfqsPage, DTO/API và trường catalog/onboarding. `SalesService.SaveAsync` chặn RFQ loại Sample làm nguồn giao dịch bán hàng.

Đề xuất thực hiện đồng bộ:

1. Gỡ menu và nút gửi mẫu; danh sách Buyer/NCC chỉ dẫn về RFQ hoặc trao đổi thương mại.
2. Backend chặn tạo mới và Submit nháp Sample bằng mã lỗi rõ ràng; không chỉ ẩn FE để API vẫn tạo được.
3. Route tạo mẫu cũ hiển thị chức năng ngừng hỗ trợ và đường tới RFQ; không tự biến yêu cầu mẫu thành yêu cầu mua hàng mà người dùng chưa kiểm tra.
4. Giữ bản ghi/tệp/mốc thời gian mẫu đã gửi để tra cứu. Nháp mẫu cũ cho xem/hủy; yêu cầu đã gửi giữ trao đổi/đóng phù hợp lịch sử.
5. Bỏ nhập mới chính sách/lượng/phí mẫu chuyên biệt nếu không còn dùng; giữ dữ liệu lịch sử, không vội DROP cột/JSON.
6. Đổi các trường nhu cầu chung thành yêu cầu chất lượng/kiểm nghiệm/chứng từ. Không gộp hay xóa nội dung cũ bằng suy đoán.
7. Kiểm tra liên kết cũ, VI/EN, quyền tệp, hạn mức RFQ và điều kiện review; mẫu không tạo doanh thu/hoa hồng hoặc chứng nhận mua hàng.

Việc ngừng tạo mới mẫu khác với xóa lịch sử. Bỏ module mẫu không giải quyết ba điểm Buyer đặt đơn, tiền theo đơn và chính sách hoa hồng; cần làm cùng đợt định hình sản phẩm.

## 6. Luồng mục tiêu gọn hơn

```mermaid
flowchart TD
  A[Tìm sản phẩm / Nhà cung cấp] --> B[RFQ và trao đổi nhu cầu]
  B --> C[Seller gửi báo giá có phiên bản]
  C --> D[Buyer đặt hàng từ báo giá]
  D --> E[Seller xác nhận đơn và chính sách phí hợp lệ]
  E --> F[Giao / Nhận theo đợt]
  E --> G[Buyer trả Seller trực tiếp]
  G --> H[Seller xác nhận thực thu và chứng cứ]
  F --> I[Hoàn tất hoặc xử lý vụ việc / trả hàng]
  H --> I
  H --> J[Hoa hồng thực thu sau hoàn theo tỷ lệ đơn]
  I --> K[Đánh giá giao dịch]
  J --> L[Đối soát phí theo Seller / Kỳ]
  L --> M[Seller trả VYGO riêng]
  N[Admin giám sát và xử lý đối soát] -.-> E
  N -.-> I
  N -.-> L
```

Giao hàng và thanh toán là các tiến độ độc lập, có thể đặt cọc trước giao hoặc thu nhiều đợt. Trạng thái đơn hiển thị dễ hiểu: chờ Seller xác nhận, đang thực hiện, giao một phần, đã giao, hoàn tất, yêu cầu hủy/điều chỉnh. Trạng thái tiền và phí sàn hiển thị riêng; khiếu nại/treo là cờ độc lập.

Menu chính đề xuất: Buyer có RFQ, Báo giá, Đơn mua, Thanh toán, Khiếu nại; Seller có RFQ nhận, Báo giá, Đơn bán, Thanh toán, Hoa hồng; Admin có Giao dịch, Đối soát thực thu, Hoa hồng/thu phí, Vụ việc, Cấu hình chính sách. Chứng từ nội bộ nằm trong chi tiết hoặc tùy chọn nâng cao.

## 7. Thứ tự triển khai và nghiệm thu

| Đợt | Phạm vi | Tiêu chí đạt |
| --- | --- | --- |
| 1 — Đặt đúng trọng tâm | Ngừng mẫu mới; Buyer đặt đơn; menu theo đơn; chính sách phí cho đơn mới | Buyer tự đặt được từ báo giá; Seller xác nhận; thiếu policy có thông báo và xử lý đúng; lịch sử mẫu vẫn đọc được |
| 2 — Đối soát theo đơn | Thu/hoàn trực tiếp theo Order; bỏ phụ thuộc hóa đơn; thống nhất số liệu Admin và phí | Có ca mua bán không Invoice vẫn hoàn tất; cọc/thu/hoàn không tính trùng; Buyer tiền hàng độc lập Seller phí sàn |
| 3 — Vận hành sàn | Timeline, thông báo, deadline, hồ sơ vụ việc Admin, dashboard/statement/nhắc phí | Theo dõi được đơn chậm, khoản chưa xác nhận, thiếu phí; gửi lỗi có retry; không tự nhận vai các bên |
| Sau đó | RFQ nhiều NCC/so sánh; tích hợp ngân hàng/vận chuyển nếu phù hợp thực tế | Đặc tả nguồn dữ liệu và quyền rõ ràng, không gọi kết quả tự khai là đã được bên ngoài xác thực |

Không xóa các bảng chứng từ cũ trước khi có đường chuyển đổi/đọc tương thích. Chuyển FE, API, nguồn tiền, hoa hồng, review và test cùng nhau; không đổi mỗi nhãn hoặc bỏ validation để cho luồng đi qua.

## 8. Bằng chứng và giới hạn kiểm chứng

Các file trọng tâm đã đối chiếu: `RfqDocumentService.cs`, `TradeService.cs`, `SalesService.cs`, `SalesSourceService.cs`, `SalesSettlementService.cs`, `SalesCompletionService.cs`, `MarketplaceService.cs`, `MarketplaceCommissionService.cs`, ProductExperienceService; các controller tương ứng; App/WorkspaceNavigation/RfqsPage/SalesPage/MarketplaceOrdersPage/CommissionPanel và điểm vào từ catalog/NCC.

Kết quả gần nhất trước rà soát: toàn bộ backend 231/231 đạt, có browser smoke riêng RFQ/báo giá/đối soát/hoa hồng. Đợt này đã chạy lại toàn bộ backend: **231 đạt, 0 lỗi, 0 bỏ qua**, TRX `VYGO_BE/VYGO.Tests/TestResults/marketplace-audit-regression.trx`. Tests kỹ thuật đạt không chứng minh luồng đã đúng mục tiêu sàn: các điểm A01–A06 vẫn là phần cần thay đổi.

Đây không phải kiểm toán pháp lý, pentest toàn hệ thống hoặc thử tải production. Trong đợt rà soát không chạy lại toàn bộ browser; các kết luận UX dựa mã FE và kiểm chứng browser của đợt trước, không giả định đang điều khiển tab local của chủ dự án.
