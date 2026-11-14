# 03 — Đặc tả FE theo bố cục FAST

Ngày 13/11/2026. Bản thiết kế trước code, chưa phải giao diện đã triển khai. Đọc cùng [nghiệp vụ](FAST-SALES-02-BUSINESS.md) và [nghiệm thu](FAST-SALES-04-ACCEPTANCE.md).

## 1. Định hướng được yêu cầu

Phân hệ giao dịch dùng cách bố trí giống hai ảnh FAST chủ dự án cung cấp: thanh chức năng gọn, danh sách dạng lưới, cửa sổ phiếu, đầu phiếu hai cột, tab chi tiết, lưới nhập nhiều dòng, tổng cuối phiếu và nút Lưu/Hủy. Không chuyển các màn quản lý chứng từ thành các thẻ marketing kích thước lớn.

Phạm vi giống FAST gồm bố cục, mật độ, vị trí thông tin và cách thao tác. Không dùng logo FAST làm thương hiệu VYGO. Màn duyệt/hợp đồng/giao hàng chưa có ảnh chi tiết được thiết kế nhất quán theo cấu trúc này, chưa xác nhận giống từng pixel.

### 1.1 Quy tắc hiển thị

- Phân hệ giao dịch có theme riêng với nền xanh lam rất nhạt, đường kẻ mảnh, tab xanh nhạt và dòng chọn nổi màu như ảnh. Không đổi màu toàn bộ onboarding/trang chủ.
- Các kích thước sau là đề xuất VYGO, không phải số đo FAST: chữ nội dung 14px, tiêu đề 18–20px, hàng bảng 32–36px, nút 28–32px. Không giảm chữ để nhét thêm cột.
- Dùng token chiều rộng chung của [form guidelines](form-guidelines.md): text 480, standard 320, code 240, short 160px; co khi thiếu chỗ. Header hai cột không đồng nghĩa control phải giãn đầy cột. Bảng dòng hàng dùng độ rộng cột riêng.
- Desktop nhãn trái, control bên phải, khoảng cách gọn. Ngày `dd/MM/yyyy` tiếng Việt; thời điểm có múi giờ rõ khi liên quan hạn chấp nhận. Tiền và lượng căn phải, đơn vị luôn nhìn thấy.
- Bảng rộng có cuộn ngang trong vùng bảng; trang không tràn ngang. Cột số phiếu/mặt hàng và hành động chính được giữ khi cuộn nếu khả thi.
- Dùng icon kèm nhãn; chỉ icon phải có tên truy cập/tooltip. Giữ nét focus và thao tác bàn phím. Không dùng màu làm thông tin trạng thái duy nhất.
- Toàn bộ nhãn VI/EN; đổi ngôn ngữ không làm mất nháp hoặc đổi giá trị mã đã chọn.

## 2. Cấu trúc menu

| Nhóm | Seller | Buyer |
| --- | --- | --- |
| Nhu cầu | RFQ nhận được | RFQ đã gửi |
| Báo giá | Giấy báo giá, Duyệt báo giá, Đóng báo giá | Báo giá nhận được, So sánh, Đề nghị điều chỉnh |
| Hợp đồng | Hợp đồng bán, Duyệt hợp đồng | Hợp đồng mua, Duyệt nội bộ nếu áp dụng |
| Đơn hàng | Đơn hàng bán, Duyệt đơn hàng, Xử lý đơn treo, Đóng đơn | Đơn mua, Duyệt mua, Theo dõi xác nhận |
| Thực hiện | Giao hàng, Phiếu xuất bán/tham chiếu ERP | Nhận hàng, Kiểm tra chất lượng |
| Tài chính | Hóa đơn, Thu tiền, Công nợ tham chiếu | Hóa đơn nhận, Thanh toán, Đối soát |
| Thiết lập | Khách hàng, Giá bán, Kho, Quy trình duyệt | Nhà cung cấp, Địa chỉ, Quy trình duyệt |

Menu theo quyền và khả năng đã triển khai. Không tạo nút giả hoặc số liệu minh họa trong vận hành thật. Khi chưa mở module, giữ trong roadmap tài liệu; không để màn trắng với nút không hoạt động.

## 3. Sổ danh sách chứng từ

### UI-00 — Yêu cầu báo giá của Buyer và hộp nhận của Seller

RFQ dùng cùng bố cục chứng từ với các phần bên dưới: thanh công cụ, đầu phiếu hai cột, tab, lưới dòng và footer Lưu nháp/Gửi/Hủy. Tất cả đường dẫn `/buyer/rfqs/new`, `/buyer/requests`, `/seller/requests`, `/rfqs` và chi tiết mở giao diện này. Không duy trì form RFQ hoặc màn trao đổi kiểu cũ song song.

- Sổ: chọn dòng, Mới, Xem, Sửa nháp, Chép dữ liệu, Tìm, Tải lại; lọc trạng thái và tìm số phiếu/đối tác/diễn giải ở server. Yêu cầu mẫu là góc nhìn riêng.
- Đầu phiếu: số tự cấp, ngày lập, Buyer, Seller, diễn giải, người liên hệ/email, nội địa/quốc tế, tiền tệ đề nghị, hạn nhận báo giá. Đối tác và loại phiếu khóa sau lưu; cần đổi thì chép phiếu mới.
- Tab Chi tiết: mã tham chiếu sản phẩm, tên hàng/lookup, đơn vị, lượng và quy cách/chất lượng. Có thêm, chuyển lên/xuống, nhân và xóa dòng. RFQ không nhập giá bán, thuế hay tổng thanh toán của Seller.
- Tab Giao hàng: nơi nhận, ngày cần, đóng gói; quốc tế có Incoterm và địa điểm. Tab Điều kiện & ghi chú: thanh toán đề nghị, mô tả nhu cầu, mẫu/chứng từ yêu cầu. Điều kiện lưu thành trường cấu trúc, không ghép vào tin nhắn.
- Tab Tệp: lưu nháp trước khi tải tệp; Seller chỉ tải được sau khi gửi. Bản đã gửi khóa tệp; không đổi nội dung tài liệu đối tác đã nhận.
- Lưu nháp cho phép chưa đủ nội dung; gửi kiểm tra đủ thông tin và xác nhận đã xem lại. Nháp không tính lượt RFQ, nháp hủy cũng không tính. Seller không thấy nháp chưa gửi.
- Phiếu đã gửi sửa bằng bản điều chỉnh có xác nhận và snapshot. Chi tiết có chọn bản đã phát hành để xem/in; hành động chỉ áp dụng bản hiện hành.
- RFQ chỉ có yêu cầu/trao đổi/đóng nhận. Chốt mua đi qua Giấy báo giá → Duyệt → Chấp nhận → Đơn hàng. Không có xác nhận giao nhận, hoàn tất mua hàng hoặc mở review ngay trên RFQ mới.
- Seller có Lập giấy báo giá từ RFQ; Buyer/Seller tra được các chứng từ thương mại liên quan theo đúng quyền.

RFQ cũ được đọc trên phiếu mới, hiển thị trạng thái lịch sử và nguyên văn nội dung. Không tự suy diễn điều kiện trong tin nhắn thành điều khoản giao dịch đã chốt. Chi tiết triển khai và kiểm tra: [RFQ thay thế](../verification/RFQ-FAST-REPLACEMENT-2026-11-13.md).

### UI-01 — Giấy báo giá Seller

```text
BÁN HÀNG > GIẤY BÁO GIÁ
Cập nhật, phát hành và theo dõi báo giá

Mới | Sửa | Xóa nháp | Chép dữ liệu | Tìm | Xem | In ▾ | Gửi ▾ | Tải lại
Từ ngày [........] Đến ngày [........] Khách hàng [........] Trạng thái [........]

□ | Đơn vị | Ngày | Số báo giá | Rev | Mã khách | Tên khách | Tiền | NT | Hiệu lực | Trạng thái
  | ...    | ...  | ...       | ... | ...      | ...       | ...  |... | ...      | ...

Tổng ... chứng từ                                  Trang ... / ...  Trước | Sau
```

Cột bổ sung có thể bật: RFQ nguồn, người lập, người duyệt hiện tại, ngày gửi, ngày khách phản hồi, tình trạng chuyển đơn. Tổng tiền không cộng lẫn VND/USD; hiển thị tổng theo từng tiền hoặc không hiện tổng đa tiền.

Chọn một dòng mới mở Sửa/Xem; chọn nhiều mở thao tác phù hợp. Nhấp đôi hoặc Enter mở Xem; không tự vào chế độ sửa phiếu đã phát hành. Nhãn Xóa chỉ xuất hiện cho nháp chưa dùng nguồn; trường hợp còn lại là Hủy/Đóng theo quyền.

“Chép dữ liệu” tạo phiếu mới, số/revision mới, không chép quyết định duyệt, chữ ký, trạng thái gửi, phân bổ hoặc liên kết đã tiêu thụ nguồn. Ngày/hiệu lực phải được kiểm tra lại. “Tìm” mở bộ lọc mở rộng, lọc server trước đếm và phân trang.

### UI-02 — Danh sách Buyer

Cùng bảng và toolbar gọn; thay mã khách bằng Seller. Buyer có Xem, So sánh, Yêu cầu điều chỉnh, Chấp nhận hoặc Từ chối tùy quyền. Không có Sửa báo giá Seller, Bỏ duyệt Seller hoặc Xóa phiếu Seller.

## 4. Cửa sổ lập/xem báo giá

### UI-03 — Đầu phiếu và các vùng cố định

```text
┌ THÊM GIẤY BÁO GIÁ ────────────────────────────────────────────────┐
│ Mã khách       [.............]  Ngày lập       [dd/MM/yyyy]        │
│ Người liên hệ  [.............]  Số báo giá     [Tự cấp khi lưu]    │
│ Hiệu lực đến   [.............]  Tiền tệ        [VND] Tỷ giá [1]    │
│ Mã thanh toán  [.............]  Trạng thái     [Lập chứng từ]      │
│ RFQ nguồn      [.............]  Phiên bản      [01]                │
│ Diễn giải      [..............................................]  │
├ Chi tiết | Chi phí | Thông tin giao hàng | Tệp đính kèm | Ghi chú ─┤
│ Thêm | Chuyển lên | Chuyển xuống | Nhân dòng | Xóa dòng            │
│ STT | Mã hàng | Tên hàng | ĐVT | Kho | Số lượng | Giá chuẩn | ...   │
│ ...                                                             │
├─────────────────────────────────────────────────────────────────┤
│ Tổng tiền hàng        ...       Chiết khấu       ...              │
│ Phí khách phải trả    ...       Thuế             ...              │
│ Tổng thanh toán       ...       Tiền tệ          ...              │
│ Duyệt: ... | Phát hành: ... | Hiệu lực: ...                       │
│ [Lưu nháp] [Trình duyệt] [Phát hành nếu được phép]       [Hủy]     │
└─────────────────────────────────────────────────────────────────┘
```

Đề xuất cửa sổ desktop 1120–1280px, tối đa chiều rộng viewport trừ lề. Nội dung có cuộn, footer hành động vẫn tiếp cận được. Có nút phóng lớn khi nhiều cột. Không mở chồng nhiều modal mất ngữ cảnh.

Trạng thái là thông tin server cộng với lựa chọn hành động được phép. Có thể cung cấp “Lưu và trình duyệt/Lưu và duyệt” để gần cách FAST; server vẫn kiểm tra quyền. Không cho chọn “Đã duyệt” tùy ý rồi lưu qua PATCH.

### UI-04 — Trường đầu phiếu

| Trường | Yêu cầu khi trình/phát hành | Hành vi |
| --- | --- | --- |
| Đơn vị | Bắt buộc nếu tổ chức nhiều đơn vị | Lọc theo quyền |
| Mã khách | Bắt buộc | Lookup mã nội bộ + pháp nhân; không nhập tự do thành đối tác khác |
| Người liên hệ | Có người nhận bản phát hành | Phân biệt người nhận thư và người có thẩm quyền chấp nhận |
| Ngày lập | Bắt buộc | Theo ngày doanh nghiệp, không phụ thuộc ngày UTC của trình duyệt |
| Số báo giá | Server cấp | Không dùng số đang xem trước như reservation |
| Hiệu lực đến | Bắt buộc | Không trước ngày lập; hiển thị thời điểm kết thúc/múi giờ |
| Tiền tệ | Bắt buộc | Đổi tiền sau nhập giá cần xác nhận nhập lại/tính lại |
| Tỷ giá | Theo chế độ nội/ngoại tệ | Nguồn + thời điểm; chưa có không tự điền 1 |
| Thanh toán | Bắt buộc trước phát hành | Chọn mã và xem mô tả/các đợt, không chỉ mã khó hiểu |
| RFQ nguồn | Có khi phản hồi RFQ | Hiển thị bản RFQ và sai khác; không sửa nguồn |
| Diễn giải | Tùy chọn | Nội dung chia sẻ và nội bộ phân biệt rõ |

### UI-05 — Tab Chi tiết

Các cột theo thứ tự nhập gần ảnh FAST: STT, Mã hàng, Tên hàng, ĐVT, Mã kho, Số lượng, Giá chuẩn, Giá báo, CK %, Tiền CK, Tiền sau CK, Mã thuế, Thuế suất, Tiền thuế, Thành tiền. Quy cách/mô tả chi tiết mở qua dòng mở rộng hoặc cột bật thêm.

- Giá chuẩn chỉ tham khảo; giá báo là đề xuất thương mại. Kho có thể ẩn với Buyer và không bắt buộc ở bước báo giá.
- Tab đi qua ô nhập; Enter xác nhận lookup hoặc chuyển ô theo quy ước thống nhất. Không chiếm tổ hợp phím trình duyệt tùy tiện.
- Thêm dòng tạo ID nháp mới; nhân dòng không nhân allocation, external ID hoặc nguồn đã tiêu thụ. Di chuyển dòng chỉ đổi thứ tự.
- Hai dòng trùng mã hàng có thể khác lô/quy cách/lịch giao; không gộp tự động. Có cảnh báo khi trùng toàn bộ dữ liệu.
- Cho ghi tên hàng ngoài catalog khi quy trình cho phép, nhưng phải có quy cách và đơn vị rõ, mã nội bộ được bổ sung trước quản lý kho.
- Sai lượng/giá/thuế báo ngay dưới ô và trong tóm tắt lỗi. Không chỉ báo lỗi 400 chung cuối phiếu.

### UI-06 — Các tab khác

| Tab | Nội dung |
| --- | --- |
| Chi phí | Loại phí, số tiền, tiền tệ, xử lý thuế, bên trả; tách phí nội bộ/khách trả, phí đã gồm/chưa gồm/chưa xác định |
| Giao hàng | Người nhận, địa chỉ, thời gian/mốc lead time, đóng gói, vận tải; Incoterm + địa điểm + phiên bản nếu dùng |
| Tệp đính kèm | Tên, loại, dung lượng, người tải, phạm vi nội bộ/chia sẻ; trạng thái upload/kiểm tra và tải lại |
| Ghi chú | Ghi chú nội bộ riêng và điều kiện gửi Buyer riêng; không dùng một checkbox mơ hồ cho tất cả |
| Chiết khấu/bộ/hàng tặng | Mở khi module có thật; mẫu dữ liệu và công thức phải được nghiệm thu trước |

Tab chiết khấu nâng cao không mặc nhiên được thêm chỉ vì FAST có. Nếu có trong giai đoạn triển khai, phải triển khai trọn tính toán, quyền và chứng từ sau.

### UI-07 — Xem, sửa và phát hành

Xem bản đã phát hành hiển thị revision bất biến, người/thời điểm phát hành, PDF và trạng thái bản hiện hành. Sửa mở nháp hoặc lệnh Tạo bản sửa đổi. Hủy đóng cửa sổ là bỏ thay đổi chưa lưu, không hủy chứng từ đã lưu; cảnh báo khi có dữ liệu chưa lưu.

Preview trước phát hành hiển thị đúng bản Buyer nhận: không giá chuẩn nội bộ khi không chia sẻ, không giá vốn/kho/ghi chú duyệt. PDF có số phiếu, revision, hai pháp nhân, đơn vị giá, điều kiện, hiệu lực và tổng. Gửi lại dùng đúng publication ID, không sinh revision chỉ vì email gửi lại.

## 5. Duyệt báo giá/đơn/hợp đồng

### UI-08 — Hàng đợi duyệt

Toolbar: Tìm, Xem, Duyệt, Trả sửa, Hủy theo quyền, Bỏ duyệt, Hiển thị quy trình duyệt, Chi tiết duyệt, Tải lại. Mặc định lọc “Đang chờ tôi”; có lựa chọn lịch sử đã xử lý.

Bảng: Chọn, Đơn vị, Loại phiếu, Ngày, Số, Revision, Đối tác, Tiền, NT, Người lập, Bước duyệt, Hạn xử lý. Mở Xem cho phép xem bản cần duyệt và chênh lệch với vòng trước.

Hộp quyết định: danh sách phiếu/giá trị, hành động, lý do, cảnh báo tác động; yêu cầu lý do khi trả sửa, bỏ duyệt, hủy. Quyết định hàng loạt trả kết quả từng dòng và giữ dòng thất bại để xử lý. Không dùng toast “Duyệt thành công” cho mọi phiếu khi có conflict.

### UI-09 — Quy trình và lịch sử duyệt

Hiển thị tuyến có cấp, chế độ All/Any, người được giao, người đã thực hiện thay, thời điểm, kết quả và lý do. Nhiệm vụ đã mất hiệu lực mang nhãn rõ. Bản đối tác chỉ thấy trạng thái phát hành/thương mại phù hợp, không thấy toàn bộ sơ đồ nội bộ.

## 6. Lấy dữ liệu và đơn hàng

### UI-10 — Chọn phiếu nguồn

Hộp chọn hai vùng: trên là phiếu nguồn có bộ lọc; dưới là các dòng và lượng khả dụng. Có Chọn tất cả dòng khả dụng và Nhận/Hủy. Hiển thị cảnh báo nguồn hết hạn, đã dùng, bị đóng, khác tiền/đối tác; nguồn không đủ quyền không xuất hiện.

Nhận chỉ đưa vào nháp trên FE; lưu mới giữ nguồn server. Nếu người khác đã sử dụng nguồn, server trả conflict có mã dòng, FE giữ nội dung người dùng và yêu cầu chọn lại. Không âm thầm giảm lượng xuống mức còn lại.

### UI-11 — Đơn hàng/hợp đồng

Giữ đầu phiếu/tab/lưới/tổng như báo giá. Bổ sung loại giao dịch, số đơn Buyer/Seller, nguồn, ngày giao, tình trạng xác nhận hai bên. Mỗi dòng xem được nguồn và các cột tiến độ: đặt, xuất, giao, nhận, chấp nhận, hóa đơn, đóng còn lại.

Hợp đồng có tổng hạn mức, hiệu lực và danh sách đơn con. Đơn từ hợp đồng hiển thị lượng/giá trị còn lại theo điều kiện. Chuyển lượng khác báo giá phải hiện bảng trước/sau của giá/chiết khấu và yêu cầu xác nhận lại khi thay đổi điều kiện thương mại.

Nút xác nhận của Buyer không đặt nhãn “Duyệt báo giá” như hàng đợi nội bộ Seller. Dùng “Chấp nhận điều kiện” hoặc nhãn đã chốt về giao kết. Hiển thị đầy đủ bản điều kiện trước khi xác nhận.

## 7. Thực hiện và kết thúc

### UI-12 — Treo và đóng

Hàng đợi treo có lý do, nguồn gây treo, thời điểm, người xử lý, loại chặn. Hộp Bỏ treo liệt kê từng lý do có thể xử lý và lý do vẫn còn. Hộp Đóng ghi phần chưa thực hiện và yêu cầu xác nhận hai bên nếu liên quan cam kết. Mở lại cho thấy kiểm tra hiệu lực và chứng từ sau, không chỉ nút đổi trạng thái.

### UI-13 — Giao, xuất và nhận

Mẫu phiếu gọn có đơn nguồn, lịch/đợt, người giao/nhận, địa điểm, lô, lượng và tệp. Phiếu xuất phải ghi rõ “ERP quản lý” hoặc “VYGO quản lý kho” theo cấu hình; không dùng dữ liệu tồn ước đoán.

Buyer có cột lượng nhận, đạt, không đạt, chờ kiểm tra và lý do. Cần màn đối chiếu lệch lượng/chất lượng; không ép chọn “Đã nhận đủ” khi chỉ nhận một phần. Hành động mở tranh chấp liên kết đúng đơn/đợt/dòng.

### UI-14 — Hóa đơn và thanh toán

Bảng hóa đơn có loại, số/ký hiệu, nhà phát hành, ngày, tiền, trạng thái nguồn và trạng thái đối soát. Nút Tải tệp không có nghĩa phát hành. Liên kết nguồn mở được đến đơn/đợt liên quan.

Thanh toán có ngày, phương thức, số tham chiếu, bằng chứng, số khai báo, số được xác nhận, phân bổ và dư chưa phân bổ. Buyer thấy “Chờ đối chiếu” sau tải chứng từ; chỉ hiển thị “Đã thu” theo quyết định có quyền/nguồn xác nhận. Chưa có công nợ đầy đủ phải hiện phạm vi dữ liệu và lần đồng bộ.

### UI-15 — Báo cáo

Tối thiểu: báo giá chờ duyệt/gần hết hạn, đơn chưa giao/giao một phần, chênh lệch nhận, đơn treo, lượng đóng còn lại, hóa đơn chưa đối soát, thanh toán chưa phân bổ. Có drill-down đến dòng nguồn. Tỷ lệ thắng chỉ tính trên chứng từ/đơn có căn cứ; không tính RFQ Responded là doanh thu.

## 8. Mobile, lỗi và trạng thái hệ thống

- Tại 320/375px, form toàn màn hình một cột; bảng có cuộn riêng hoặc chỉnh từng dòng. Không buộc modal desktop vượt viewport.
- Tại 768/1024/1440px kiểm tra đầu phiếu, tab, footer và lookup; bàn phím không che nút lưu trên điện thoại.
- Loading khác rỗng; lỗi tải có Thử lại; gửi lỗi giữ nháp. Gửi lại dùng cùng request key khi nội dung chưa đổi.
- Stale version: giữ bản nhập và hiển thị thay đổi server; không tự ghi đè hoặc báo đã lưu.
- Mất quyền hoặc hết hạn trong lúc mở phiếu phải được BE từ chối rõ; FE cập nhật hành động được phép.
- Đổi trang/đối tác/ngôn ngữ khi có nháp phải bảo toàn hoặc cảnh báo phù hợp. Hủy upload không xóa nhầm tệp đã dùng trong publication.
- Thông báo liên kết đến đúng phiếu/revision; nếu nhiệm vụ cũ, mở bản hiện hành nhưng không thực thi lại hành động cũ.

## 9. Tiêu chí xác nhận giống FAST

| Nội dung | Căn cứ nghiệm thu |
| --- | --- |
| Danh sách và cửa sổ báo giá | Hai ảnh chủ dự án cung cấp + wireframe UI-01/UI-03 |
| Vị trí header/tab/lưới/tổng/footer | Thứ tự và vùng chức năng đúng tài liệu này |
| Thanh công cụ và lookup | Có hành động tương đương theo quyền, không chỉ icon trang trí |
| Màn duyệt/giao/xuất/tài chính | Cần đối chiếu thêm ảnh/cấu hình FAST nếu yêu cầu giống từng pixel |
| Màu/kích thước | Bộ token riêng phân hệ, chốt bằng preview trước khi áp dụng hàng loạt |
| Hành vi thật | API và các tình huống tại tài liệu 04 đạt; ảnh chụp giao diện không thay nghiệm thu nghiệp vụ |

Đặc tả này chuẩn bị việc xây FE trong repository React hiện tại; không tạo một website mới hoặc thay toàn bộ ứng dụng bằng mẫu khác.
