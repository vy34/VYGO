# Trust Profile — căn cứ xác minh công khai

## Phạm vi triển khai

Tab **Xác minh** trên `/suppliers/:id` giải thích từng kết quả còn hiệu lực: loại kiểm tra, chủ thể, phạm vi, phương thức, ngày đối chiếu/phê duyệt và hạn xác minh. Chứng nhận có thêm đơn vị cấp, số và địa chỉ trong hồ sơ đối chiếu. Không suy ra cơ sở hoặc sản phẩm được bao phủ chỉ từ badge tổng thể.

- L1 chỉ ghi nhận Admin đã đối chiếu khi có quyết định phê duyệt của Admin; không mô tả các cấp tự động cũ hoặc dữ liệu thiếu lịch sử thành kiểm tra thủ công.
- L2 lấy chủ thể, địa chỉ, số, đơn vị cấp và phạm vi từ review nguồn đã xác nhận. Không dùng phạm vi Seller yêu cầu làm kết luận. Chỉ nhận review mới nhất của chứng chỉ trong snapshot đã duyệt, trạng thái Active/Verified, đã kiểm tra nguồn/danh tính/phạm vi và còn hiệu lực. Hạn công khai không vượt hạn grant.
- L3 dùng phạm vi công khai trên grant, có quyết định Admin và application Approved với reviewer/approver khác nhau. Không đọc hoặc công khai người liên hệ/thông tin tham chiếu, bằng chứng riêng hay ghi chú thẩm định.
- Các nhóm giới thiệu, sản phẩm, công suất, cơ sở vật chất, thị trường, kinh nghiệm, điều kiện thương mại và phiếu kiểm nghiệm do Seller công bố được đánh dấu **tự khai, chưa xác minh riêng**. Phạm vi thật đã kiểm tra được mô tả trong từng kết quả bên trên.
- L0 và trường hợp không đủ lịch sử công khai có thông báo rõ, không tạo ngày kiểm tra hoặc phạm vi giả. Ngày hết hiệu lực chưa được công bố hiển thị đúng tình trạng; không diễn giải thành bảo đảm vô thời hạn.

## Chia sẻ và tải tóm tắt

- Đã bỏ nút **Sao chép liên kết**. URL `/suppliers/:id#verification` vẫn mở và cuộn đến mục Xác minh; URL hồ sơ hiện có trong bản Word tải xuống.
- **Tải bản Word (.docx)** lấy lại `GET /api/v1/suppliers/{id}/trust-report` trước khi xuất tài liệu Word khổ A4. Tài liệu có bảng nhãn–giá trị, tiêu đề từng phần, số trang, kết quả xác minh, thông tin tự khai và giới hạn xác minh/quyền riêng tư. Tệp chỉ gồm DTO công khai, thời điểm tạo và URL xem trạng thái hiện tại. Thư viện xuất Word chỉ được tải khi người dùng bấm tải.
- Endpoint chỉ dành cho gian hàng Published, gọi cơ chế hết hạn hiện có trước khi tạo report, trả 404 nếu gian hàng không công khai. Detail/report dùng `Cache-Control: no-store`.
- Tài liệu gốc, ID/hash tệp riêng, URL nguồn nội bộ, OCR, ghi chú/lý do Admin, danh tính reviewer/approver và người tham chiếu không có trong DTO công khai. Các quyền tải bằng chứng riêng không được thay đổi.
- Bản tóm tắt là ghi nhận tại thời điểm tạo. URL dùng để đọc trạng thái hiện tại; không thể thu hồi tài liệu đã được tải về. Chức năng không khẳng định bảo lãnh giao dịch, chất lượng hoặc đủ điều kiện xuất khẩu.

## Kiểm chứng

- Build backend cấu hình `TrustProfile`; frontend production build. Không cần migration.
- Các nhóm `SupplierTests`, `L3VerificationTests`, `OnboardingTests`: kiểm tra metadata thật, phạm vi lấy từ review, ngày phê duyệt, giới hạn hiệu lực, dữ liệu riêng tư không bị trả ra public, hết hạn/thu hồi, gian hàng ẩn, L0/404 và L3 có hai người khác nhau.
- Chrome với API giả lập: deep link, hai ngôn ngữ, UI 1440/390/320px, sao chép URL, nội dung tệp tải xuống, gọi lại API trước xuất, thay đổi cấp khi grant hết hiệu lực và lỗi xuất khi hồ sơ không còn public. Không có JavaScript exception không được xử lý.
- Ảnh kiểm tra: `.local/supplier-trust-report-{1440,390,320}.png`. Đã xem ảnh mobile.
- Lint các component mới không có lỗi; trang chi tiết còn cảnh báo `set-state-in-effect` ở logic tải đã có trước thay đổi. Build ứng dụng còn cảnh báo bundle lớn.

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore -c TrustProfile -m:1 -p:UseSharedCompilation=false --filter 'FullyQualifiedName~SupplierTests|FullyQualifiedName~L3VerificationTests|FullyQualifiedName~OnboardingTests'
npm --prefix VYGO_FE run build
```

Cần khởi động lại backend đang chạy để nạp endpoint và DTO mới. Chưa thay hoặc dừng phiên debug của người dùng.

Tham khảo cách trình bày kết quả và phạm vi thẩm định của [Alibaba Verified Suppliers](https://activity.alibaba.com/page/verifiedsuppliers.html). Không gán cơ chế kiểm tra thực địa của bên tham khảo cho các cấp VYGO không có căn cứ tương ứng.

## Bổ sung giao diện đánh giá nhanh và cơ sở cung ứng

- Khối **Đánh giá nhà cung cấp** đặt ở đầu tab **Xác minh**, cạnh badge trong cùng thẻ. Hiển thị trạng thái đối chiếu pháp lý, số chứng nhận, số địa chỉ cơ sở có trong hồ sơ và ngày đối chiếu gần nhất. Chỗ thiếu dữ liệu ghi **Chưa công bố**.
- Bố cục tab dùng tiêu đề/kicker chung với các tab hồ sơ khác, phần tóm tắt phẳng và nút báo cáo vừa nội dung. Kết quả chi tiết trình bày thành hàng nhãn–giá trị với nền xen kẽ; phần nội dung nhúng không lặp tiêu đề “Căn cứ xác minh” hoặc thêm badge thứ hai. Hộp thoại báo cáo vẫn có tiêu đề và bố cục độc lập.
- Để dễ theo dõi, tab chia ba mục đánh số: kết quả xác minh, cơ sở/hình ảnh và thông tin tự khai. Mỗi kết quả là một hàng thu gọn, luôn hiện tên, số chứng nhận/chủ thể, cấp và ngày hiệu lực/ghi nhận; bấm mở để xem chi tiết. Liên kết từ cơ sở tự mở đúng kết quả trước khi đưa tiêu điểm đến đó. Báo cáo dạng hộp thoại vẫn mở đầy đủ kết quả mặc định. Nội dung giới hạn xác minh/quyền riêng tư nằm trong nhóm mở rộng riêng.
- **Bố cục hiện hành sau tinh chỉnh:** tab chỉ giữ tiêu đề, badge, ngày đối chiếu gần nhất, nút mở báo cáo và danh sách kết quả thu gọn. Bỏ dãy chỉ số, thanh công cụ và các nhóm nội dung lặp. Cơ sở/hình ảnh, thông tin tự khai, chia sẻ/tải tóm tắt và các giới hạn chi tiết nằm trong báo cáo đầy đủ; mở báo cáo trực tiếp từ tab. Ghi chú ngắn trên tab vẫn phân biệt nội dung Seller cung cấp với phạm vi đã đối chiếu. Mô tả ba nhóm phía trên áp dụng trong báo cáo đầy đủ.
- Bấm badge hoặc **Xem báo cáo đánh giá** mở hộp thoại tại chỗ. Mỗi lần mở sẽ đọc lại report từ API trước khi hiển thị; có trạng thái tải, lỗi/thử lại và đồng bộ cấp công khai theo kết quả mới.
- Phần **Tìm hiểu nơi cung ứng** nhóm các chứng nhận theo cùng chủ thể và địa chỉ trong review. Mỗi địa chỉ có phạm vi, chứng nhận, ngày đối chiếu và hiệu lực. Bấm chứng nhận sẽ đưa tiêu điểm đến kết quả làm căn cứ; không suy ra mọi cơ sở hoặc sản phẩm của Seller đều được bao phủ.
- Lối đi nhanh **Cơ sở & hình ảnh** trong báo cáo giúp Buyer đến đúng phần cần đọc mà không phải cuộn qua toàn bộ kết quả.
- Ảnh/video, mô tả cơ sở và vùng nguyên liệu do Seller cung cấp nằm trong nhóm thu gọn có nhãn **Tự khai**. Không tự gắn ảnh với địa chỉ đã đối chiếu, không gắn nhãn ảnh/video đã xác minh hay kiểm tra thực địa. Các phần ảnh/video trên tab giới thiệu cũng có nhãn nguồn.
- Ảnh có thể mở lớn, chuyển trước/sau bằng nút hoặc phím mũi tên. Escape đóng ảnh và giữ báo cáo đang mở; đóng báo cáo trở về hồ sơ. Video trong nhóm báo cáo không tự phát; nội dung nhóm media chỉ được dựng khi người dùng mở nhóm.
- Báo cáo và ảnh dùng native dialog, hỗ trợ bàn phím, giới hạn chiều cao theo màn hình, khóa cuộn nền và có nút đóng rõ. Giữ nhận diện xanh/kem của gian hàng; mobile dùng hàng nhãn–giá trị để số liệu không bị ép vào cột hẹp.
- Không thêm schema hoặc quyền xem bằng chứng riêng. Nội dung cơ sở được đối chiếu hiện lấy từ chứng nhận; UI không mô tả đây là hoạt động kiểm tra thực địa.

Kiểm chứng bổ sung: `node scripts/supplier-assessment-browser-smoke.mjs` (mặc định Vite cổng 5192, hoặc đặt `VYGO_UI_ORIGIN`). Script dùng API giả lập, kiểm tra Việt/Anh, 1440/768/390/320px, mở báo cáo qua badge, tải dữ liệu mới, liên kết cơ sở–chứng nhận, nhóm media, ảnh tải được, phím mũi tên/Escape, trạng thái lỗi/thử lại, L0 và thiếu media. Không có JavaScript exception không được xử lý. Build frontend đạt; lint các component/helper mới không có lỗi hoặc warning.

Ảnh kiểm tra bổ sung: `.local/supplier-assessment-summary-*.png`, `.local/supplier-assessment-report-*.png`, `.local/supplier-assessment-facilities-*.png`. Đã xem ảnh desktop/mobile để chỉnh bố cục và badge.

Tinh chỉnh cuối: báo cáo desktop dùng hàng nhãn trái–giá trị phải, mobile xếp dọc. Thanh cuộn của hộp báo cáo được ẩn bằng CSS, vẫn cuộn được bằng chuột, bàn phím và cảm ứng. Browser smoke đã kiểm tra cấu trúc DOCX, bảng A4, tiếng Việt/Anh, gọi API mới trước xuất, L0, lỗi tải và loại trừ dữ liệu riêng tư. File mẫu từ dữ liệu giả lập nằm ở `.local/supplier-trust-summary-{vi,en}.docx`.
