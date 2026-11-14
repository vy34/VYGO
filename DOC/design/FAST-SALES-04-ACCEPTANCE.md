# 04 — Kiểm soát sai sót và tiêu chí nghiệm thu

Ngày 13/11/2026. Đây là kế hoạch kiểm tra trước triển khai, **chưa có kết quả chạy**. Mỗi case cần lưu kết quả thực tế, phiên bản code, cấu hình và bằng chứng sau khi module được xây.

## 1. Cách dùng

Mã `Bxx` liên quan [nghiệp vụ](FAST-SALES-02-BUSINESS.md); `UI-xx` liên quan [FE](FAST-SALES-03-FRONTEND.md). Kiểm tra nghiệp vụ ở server/database trước, sau đó browser cho thao tác người dùng. Dữ liệu kiểm thử dùng database/tệp riêng, không seed đơn giả vào dữ liệu VYGO thật.

## 2. Những điều luôn phải đúng

1. Không có xác nhận thương mại do quyết định duyệt nội bộ tự tạo thay đối tác.
2. Chỉ bản đã phát hành và còn khả dụng mới được chấp nhận; quyết định ghi đúng revision.
3. Không có chứng từ nguồn đã đóng/hết hạn/không đủ quyền được kế thừa mới.
4. Không có cùng nguồn báo giá trực tiếp bị tiêu thụ trong hai đơn hoạt động.
5. Tổng phân bổ lượng/tiền không vượt nguồn; kiểm tra và ghi phải đồng thời an toàn.
6. Phiếu giao và xuất không làm giảm kho hai lần; đồng bộ ERP không nhân đôi nghiệp vụ.
7. Không thay dữ liệu chứng từ đã chốt bằng giá/catalog/địa chỉ hiện tại.
8. Đóng không xóa công nợ; bỏ đóng không gia hạn báo giá; bỏ treo không xóa mọi lý do chặn.
9. Không lộ giá vốn, ghi chú duyệt, kho nội bộ hoặc chứng từ của tổ chức khác.
10. Mọi sửa đổi có tác động thương mại có actor, thời điểm, revision và lý do truy vết được.

## 3. Ma trận kiểm tra chức năng

| Mã | Tình huống | Kết quả bắt buộc |
| --- | --- | --- |
| B01 | Lập RFQ nháp thiếu dữ liệu rồi gửi | Lưu nháp được; gửi thiếu bị chặn có lỗi theo trường |
| B02 | Seller chỉ trả lời tin nhắn | RFQ có trao đổi, không có báo giá/đơn/doanh thu tự sinh |
| B03 | Sửa yêu cầu RFQ sau khi đã có báo giá | Tạo lịch sử yêu cầu mới, đánh dấu cần xác nhận điều kiện cũ |
| B04 | Nhân viên không có quyền chọn “Lưu và duyệt” | BE từ chối hoặc chỉ nhận trình theo lệnh hợp lệ; không Approved |
| B05 | Duyệt nhiều cấp | Hoàn thành một cấp chưa đủ thì chưa phát hành |
| B06 | Song song All và Any | All cần đủ nhiệm vụ; Any khóa nhiệm vụ còn lại theo cấu hình; audit giữ đủ |
| B07 | Trả sửa rồi trình lại | Vòng mới; liên kết/nhiệm vụ cũ không duyệt được |
| B08 | Thay chính sách duyệt khi đang chờ | Phiếu vẫn có snapshot tuyến; chuyển tuyến phải ghi sự kiện |
| B09 | Ủy quyền hết hạn hoặc vượt phạm vi | Không cho duyệt; ghi quyền gốc khi duyệt thay hợp lệ |
| B10 | Phát hành báo giá | Buyer nhận đúng snapshot/PDF, không có nội dung nội bộ |
| B11 | Sửa giá sau phát hành | Tạo revision mới; bản Buyer đã nhận không bị viết lại |
| B12 | Báo giá hết hạn lúc Buyer đang mở | Server chặn chấp nhận/tạo nguồn dù FE chưa refresh |
| B13 | Chấp nhận với lượng/địa chỉ làm đổi điều kiện | Chuyển thành đề nghị điều chỉnh/xác nhận mới, không accepted nguyên bản |
| B14 | Bỏ duyệt báo giá đã chuyển đơn | Bị chặn; hướng sang sửa đổi/đối ứng có kiểm soát |
| B15 | Chuyển một phần báo giá thành đơn trực tiếp | Nguồn đã dùng không tạo đơn thứ hai; lượng chưa đặt không tự tái khả dụng |
| B16 | Gom nhiều báo giá cùng đối tác | Lưu nguồn từng dòng; mỗi nguồn đánh dấu dùng đúng một lần |
| B17 | Gom nguồn khác pháp nhân/tiền không tương thích | Chặn rõ nguồn/dòng gây lỗi |
| B18 | Hủy đơn nháp chưa chốt có reservation | Giải phóng đúng nguồn trong transaction, giữ log; không ảnh hưởng đơn khác |
| B19 | Hợp đồng khung nhiều đơn | Tổng lượng/giá trị trong hạn; hợp đồng đóng không sinh đơn mới |
| B20 | Lượng đặt thấp hơn bậc chiết khấu báo giá | Tính lại, hiển thị chênh lệch; cần xác nhận điều kiện trước chốt |
| B21 | Dùng bộ số mục 8.3 của tài liệu 02 | Tổng sau CK 1.300.000, thuế kiểm thử 130.000, tổng 1.430.000 VND |
| B22 | Không có giá/tỷ giá, giá 0 không có loại miễn phí | Không tự dùng giá/tỷ giá 0 hoặc 1 để phát hành |
| B23 | Thuế 0%, không chịu, không kê khai | Lưu/hiển thị/phát hành phân biệt đúng mã, không gộp |
| B24 | Hóa đơn chia đợt và làm tròn | Tổng phân bổ cuối bằng đúng tiền đơn; không trừ CK hai lần |
| B25 | Đặt 40 tấn, giao 25, nhận 25, đạt 24, chờ 1 | Các tiến độ độc lập đúng; không tự ghi nhận đủ/hoàn tất |
| B26 | Xuất vượt lượng còn lại/dung sai chưa được chấp nhận | Chặn trước khi tạo biến động |
| B27 | Giao hàng rồi ghi xuất rồi nhận callback ERP cùng nghiệp vụ | Không giảm kho hoặc lượng nguồn hai lần |
| B28 | Chuyển đổi kg/tấn, bao chưa có định lượng | Đúng hệ số kg/tấn; chặn quy đổi bao/container khi thiếu quy cách |
| B29 | Chế độ VYGO quản lý kho, lượng tồn không đủ | Không ghi xuất âm ngoài chính sách đã xác nhận |
| B30 | Buyer tải biên lai | Chờ đối chiếu; không tự tăng tiền đã thu |
| B31 | Một khoản thu chia nhiều hóa đơn, một hóa đơn nhiều lần thu | Tổng phân bổ và dư đúng; chặn vượt nguồn |
| B32 | Nhận cọc rồi phân bổ sau | Tiền đã thu không bị cộng thêm lần hai |
| B33 | Callback hóa đơn trùng hoặc cũ đến sau | Không sinh trùng/khôi phục trạng thái lỗi thời |
| B34 | Hoàn tiền/hàng trả/điều chỉnh hóa đơn | Có nguồn đối ứng, audit; không xóa dữ liệu gốc |
| B35 | Bỏ một lý do treo khi còn tranh chấp | Đơn vẫn bị chặn theo lý do còn lại |
| B36 | Đóng đơn còn thiếu 2 tấn | Giữ lượng đã thực hiện và lượng đóng riêng, có lý do/xác nhận cần thiết |
| B37 | Bỏ đóng báo giá đã hết hạn/đã chuyển đơn | Không gia hạn và không được chuyển đơn mới |
| B38 | Đơn đã có xuất/hóa đơn rồi bỏ duyệt | Chặn; xử lý chứng từ sau đúng luồng trước |
| B39 | Buyer xem/tải bản nội bộ Seller bằng URL trực tiếp | Từ chối cả API metadata và download |
| B40 | Admin xác minh Seller thử duyệt giá | Từ chối nếu không có quyền thương mại hợp lệ |
| B41 | Người dùng đổi tổ chức nhưng dùng ID phiếu cũ | Không lộ dữ liệu hoặc mutation xuyên tổ chức |
| B42 | Giá/catalog/địa chỉ thay đổi sau chốt | Bản đã chốt và PDF vẫn giữ snapshot |

## 4. Đồng thời, thất bại và khôi phục

| Mã | Tình huống | Kết quả bắt buộc |
| --- | --- | --- |
| C01 | Hai request cùng chuyển một báo giá thành hai đơn | Chỉ một thành công; request thua conflict; không có allocation dư |
| C02 | Hai request lấy phần lượng cuối hợp đồng/kho | Không vượt nguồn, transaction rollback sạch |
| C03 | Hai người cùng duyệt nhiệm vụ Any | Một quyết định hiệu lực; kết quả có thể đọc lại nhất quán |
| C04 | Nhấp đôi/chậm mạng/retry cùng key và payload | Trả cùng kết quả, không tăng số đơn/thu tiền hai lần |
| C05 | Cùng key nhưng payload khác | Conflict, không sửa chứng từ đã tạo |
| C06 | Lưu phiên bản cũ | Conflict, giữ nháp FE và cho đối chiếu; không last-write-wins |
| C07 | Cấp số đồng thời | Không trùng số theo phạm vi; rollback không tái dùng số đã phát hành |
| C08 | Lỗi giữa lưu phiếu và phân bổ | Không có phiếu nửa vời hoặc nguồn bị giữ sai |
| C09 | Email lỗi sau commit | Nghiệp vụ đã thành công; outbox gửi lại, không duyệt lại |
| C10 | ERP timeout rồi callback thành công | Đối soát cùng external key; không tạo lần hai khi bấm thử lại |
| C11 | Rút quyền khi người dùng đang mở phiếu | Server kiểm tra quyền mới tại mutation |
| C12 | Upload dở hoặc tệp chưa được kiểm tra | Không phát hành bản có tệp lỗi; nháp còn để thử lại |
| C13 | Đã có đơn trực tiếp rồi tạo revision báo giá mới và chuyển lần nữa | Chặn theo QuotationId gốc, không lách giới hạn bằng revision |
| C14 | Buyer chấp nhận bản cũ đồng thời Seller phát hành bản thay thế | Chỉ một chuyển tiếp hợp lệ theo transaction/version; không có hai bản cùng mở quyết định mới |

## 5. Giao diện và bảo toàn dữ liệu nhập

| Mã | Kiểm tra | Kết quả |
| --- | --- | --- |
| U01 | UI-01/UI-03 so với hai ảnh tham chiếu | Đúng toolbar, đầu phiếu, tab, lưới, tổng, footer; không chuyển sang card |
| U02 | 320/375/768/1024/1440px | Không tràn trang, không che nút; bảng rộng cuộn trong vùng |
| U03 | Bàn phím/lookup/tab/modal | Có focus, chọn mã đúng, Escape không làm mất nháp âm thầm |
| U04 | Đổi VI/EN | Không reset phiếu; ngày/tiền đổi cách hiển thị, không đổi giá trị |
| U05 | Mất mạng gửi lại | Giữ dữ liệu, dùng lại key đúng; không có thông báo thành công giả |
| U06 | Hàng loạt có phiếu không đủ quyền/hết phiên bản | Hiển thị kết quả từng dòng, giữ lỗi để xử lý |
| U07 | Xem/in/gửi Buyer | Đúng revision và phạm vi dữ liệu; không lộ cột ẩn nội bộ trong PDF/export |
| U08 | Gửi lại email | Dùng cùng publication; không tăng revision thương mại |
| U09 | Đổi đối tác/tiền tệ sau lấy nguồn | Cảnh báo và yêu cầu chọn lại, không giữ nguồn sai |
| U10 | Nhân dòng/chép phiếu | Không chép trạng thái duyệt, external ID, phân bổ, chữ ký |
| U11 | Empty/loading/error | Phân biệt rõ, có thử lại; không dùng số liệu giả |
| U12 | Điện thoại có bàn phím mở | Có thể tiếp cận trường đang sửa và nút hoàn tất |

## 6. Dữ liệu cũ và nâng cấp

1. Chụp số lượng RFQ, sự kiện, review và tệp trước nâng cấp; migration có kế hoạch rollback/backup riêng.
2. Migrate schema trước, backfill chỉ trường xác định được; kiểm tra số lượng và FK sau backfill.
3. RFQ cũ giữ message nguyên văn, không tự tạo Quotation/Order hoặc suy diễn điều khoản từ văn bản.
4. Review cũ vẫn tra được với căn cứ lịch sử; review giao dịch mới dựa đơn/nhận phù hợp. Không gọi toàn bộ dữ liệu cũ là đơn đã kiểm chứng.
5. Feature flag theo tổ chức, chạy thử trên môi trường riêng; không chuyển toàn bộ user sang luồng mới một lần khi chưa nghiệm thu.
6. Lưu bảng mapping ID nội bộ/external, phạm vi dữ liệu và dấu thời gian đồng bộ. Có báo cáo lệch nguồn để xử lý.

## 7. Điều kiện trước khi mở vận hành

| Nhóm | Bằng chứng cần có |
| --- | --- |
| Nghiệp vụ | Các quyết định D01–D08 liên quan giai đoạn đã có kết luận; case áp dụng đạt |
| Phân quyền | Kiểm tra truy cập chéo tổ chức, tải tệp/PDF/export, ủy quyền và Admin đạt |
| Tiền/lượng | Bộ số từ nghiệp vụ thật đối chiếu độc lập; test phân bổ, làm tròn và đồng thời đạt |
| FE | Build/lint phù hợp; browser trên các kích thước; không lỗi runtime chưa xử lý |
| Tích hợp | Sandbox ERP/nhà hóa đơn; retry, webhook, đối soát và nguồn chịu trách nhiệm rõ |
| Dữ liệu | Migration được thử phục hồi; dữ liệu cũ không biến thành giao dịch mới giả |
| Vận hành | Theo dõi outbox lỗi, integration conflict, treo, cấp số, sai lệch tiền/lượng; có người chịu trách nhiệm xử lý |

Case không áp dụng phải ghi lý do và giai đoạn hỗ trợ, không đánh dấu đạt. Nếu chưa có tích hợp phát hành hóa đơn/kho thật thì nghiệm thu ở mức tham chiếu; giao diện phải thể hiện đúng phạm vi đó.
