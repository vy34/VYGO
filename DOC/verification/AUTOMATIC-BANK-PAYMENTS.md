# Thanh toán ngân hàng tự động — 23/11/2026

Nguồn nghiệp vụ: `DOC/VYGO_Dac_ta_Thanh_toan_Tu_dong_SePay_BankHub.docx`. Tài liệu được dùng làm đặc tả tham chiếu; API và cách xác thực được đối chiếu tài liệu SePay chính thức khi triển khai.

## Luồng sử dụng

1. Seller vào **Ngân hàng nhận tiền** (`/seller/banking`), liên kết tài khoản qua Hosted Link của SePay. Mặc định yêu cầu hồ sơ đã xác minh L1. Không nhập mật khẩu/OTP vào VYGO.
2. Backend tự tìm/tạo company theo định danh Seller, lưu company mapping và phiên liên kết. Chỉ dữ liệu lấy lại từ API Bank Hub mới kích hoạt tài khoản; redirect/webhook không tự chứng minh liên kết thành công.
3. Tài khoản đầu tiên đang hoạt động trở thành mặc định. Seller có thể đổi mặc định; việc hủy liên kết ngừng cấp yêu cầu mới cho tài khoản đó. Yêu cầu cũ giữ snapshot để đối soát.
4. Buyer mở tab **Thanh toán** của đơn hàng và bấm **Thanh toán** ở đợt cần trả để mở popup QR. Chỉ khi mở popup, giao diện mới phát hành/lấy lại yêu cầu của đúng đợt đã chọn, với tài khoản nhận hợp lệ và VND. Có thể thanh toán trước hạn; đợt chờ nhận hàng vẫn bị chặn khi chưa có mốc nhận hàng. Backend quyết định số tiền, mã và tài khoản; không nhận số tiền do frontend tự đặt. Khi ngân hàng xác nhận đủ tiền, popup và cột Thao tác hiển thị **Đã thanh toán**, không còn QR hoặc nút trả lại cho đợt đó.
5. Buyer chuyển khoản đúng nội dung. Không cần tải ảnh hoặc khai báo đã chuyển tiền nếu ngân hàng đối soát thành công.
6. IPN được xác thực và lưu vào inbox trước khi trả `{"success":true}`. Worker tạo phiếu thu `SalesDocument/Payment/Confirmed`, phân bổ vào đúng đợt của lịch hiện có, cập nhật số đã nhận/dư nợ và chạy đồng bộ phí theo quy tắc hiện có.
7. Notification và outbox được lưu cùng transaction với phiếu thu. SignalR báo thay đổi sau commit; giao diện đọc lại REST. Polling khi đang mở trang, focus và reconnect giúp đồng bộ khi mất kết nối.
8. Admin xem khoản sai lệch tại `/admin/banking`, gồm mã giao dịch, số đã phân bổ/phần dư, lý do kiểm tra, dữ liệu nguồn và phiếu thu được tạo. Có nút thử lại sự kiện đã vào dead letter.

Luồng hiện tại chốt lịch thanh toán trên **Order**. Vì vậy yêu cầu và phiếu thu được gắn vào Order, giữ nguyên chuỗi RFQ → báo giá/hợp đồng → đơn. Không tạo một hệ thống số dư song song với `OrderMoney` và `PaymentScheduleCalculator`.

## Quy tắc tự động

| Tình huống | Kết quả |
| --- | --- |
| Credit, đúng mã/tài khoản/Seller và đợt hợp lệ | Tạo phiếu thu đã xác nhận từ ngân hàng |
| Chuyển thiếu hoặc chuyển nhiều lần | Cộng các giao dịch khác ID, trạng thái `PartiallyPaid`; QR cập nhật số còn thiếu |
| Đã đủ số tiền yêu cầu | `Paid`, ngừng hiển thị QR |
| Chuyển dư | Chỉ phân bổ phần còn nợ; phần dư ở `ReviewRequired/EXCESS_AMOUNT` |
| IPN lặp hoặc poll gặp lại giao dịch | Không tạo phiếu thu lần hai; unique provider/transaction và inbox dedup |
| Sai mã, sai tài khoản, nhầm Seller | Chuyển kiểm tra, không tăng tiền đã nhận |
| Nội dung chuyển khoản trùng nhiều yêu cầu cùng tài khoản và thời gian | Chuyển kiểm tra `PAYMENT_MEMO_AMBIGUOUS`, không tự chọn yêu cầu |
| Debit hoặc số tiền bằng 0 | Lưu giao dịch `Ignored`, không ghi nhận thu |
| Thời điểm chuyển ngoài hiệu lực yêu cầu | Chuyển kiểm tra |
| IPN nhận muộn nhưng giao dịch thực tế trong hiệu lực | Có thể đối soát nếu lịch/đơn còn hợp lệ |
| Lịch thay đổi, đơn hoàn tất, có hold/đề xuất thay đổi | Chuyển kiểm tra |
| Đã có khai báo thủ công có thể trùng giao dịch | Chuyển kiểm tra, không đoán để tạo thêm phiếu |
| Xác nhận thủ công dùng lại ID ngân hàng đã phân bổ | Chặn bằng `BANK_TRANSACTION_ALREADY_ALLOCATED` |

Yêu cầu có hiệu lực 24 giờ. Một yêu cầu đang hiệu lực được dùng lại khi mở trang nhiều lần. Popup hiển thị mẫu VietQR `print` với logo, QR lớn và thông tin nhận tiền trong ảnh, không có khung nội dung chuyển khoản riêng. QR dùng `TransferMemo`, ví dụ `Thanh toan tien coc 30% don hang ORD-0000008`. Khi ảnh không tải được, hiển thị số tiền, tài khoản, người nhận và nội dung dạng văn bản để sao chép. Nội dung không dấu được lưu cùng yêu cầu; ngân hàng trả về có dấu, thay đổi hoa/thường hoặc khoảng trắng vẫn có thể đối chiếu. Đơn hàng dùng đúng số đơn ORD, không gọi thành hóa đơn khi chưa có hóa đơn.

Mã `PaymentCode` duy nhất tiếp tục được lưu nội bộ. Các mã đã cấp vẫn đối soát được. Yêu cầu cũ được bổ sung nội dung dễ đọc khi mở lại popup, giữ nguyên mã cũ. Nếu giao dịch không có mã, chỉ tìm các yêu cầu có cùng định danh tài khoản ngân hàng, số tài khoản, nội dung khớp đầy đủ và thời điểm chuyển trong hiệu lực. Nhiều kết quả khớp hoặc nhiều mã/mã mâu thuẫn được chuyển kiểm tra. Không dò chỉ bằng số tiền hay số đơn.

Migration `20261123080223_AddReadableBankTransferMemo` thêm cột nội dung và chỉ mục tra cứu theo tài khoản/thời gian; cần áp dụng cùng phiên bản backend này.

SQL Server bảo vệ số tiền chính xác bằng `decimal(19,0)`, các unique index, foreign key và check constraint. Đối soát ngân hàng dùng cùng transaction lock `VYGO:SalesWorkflow` với phiếu thu thủ công; cấp yêu cầu lấy thêm lock banking để không tranh chấp với đổi/hủy tài khoản. Không có API xóa dữ liệu tài chính.

## Cấu hình để bật

Module mặc định **tắt**. Đã thêm migration `20261123023543_AddAutomaticBankPayments` và áp dụng vào database local được cấu hình của dự án; không bật dịch vụ hoặc gửi yêu cầu tới SePay thật trong quá trình kiểm thử.

Cấp secret ở backend qua user-secrets/biến môi trường/secret manager. Không đưa vào `VITE_*` hoặc source:

```text
BankHub__Enabled=true
BankHub__BaseUrl=https://bankhub-api.sepay.vn/v1/
BankHub__ClientId=<SePay cấp>
BankHub__ClientSecret=<SePay cấp>
BankHub__IpnApiKey=<khóa IPN SePay cấp/cấu hình>
BankHub__EventSecretKey=<secret đã đăng ký cho webhook sự kiện>
BankHub__CompletionRedirectUri=https://<frontend>/seller/banking
BankHub__MinimumTrustLevel=1
```

Khởi động backend sẽ từ chối bật module nếu thiếu các khóa cần thiết hoặc redirect không phải HTTPS. `BaseUrl` có thể thay bằng endpoint sandbox chính thức được SePay cung cấp cho môi trường thử nghiệm.

Hai endpoint nhận từ SePay dùng **hai cơ chế xác thực khác nhau**:

| Endpoint công khai | Header |
| --- | --- |
| `POST /api/webhooks/sepay/ipn` | `Authorization: Apikey <BankHub:IpnApiKey>` |
| `POST /api/webhooks/sepay/bank-events` | `X-Secret-Key: <BankHub:EventSecretKey>` |

Đăng ký webhook sự kiện với `auth_type=SECRET_KEY` và URL `/api/webhooks/sepay/bank-events` tại SePay; cấu hình URL IPN `/api/webhooks/sepay/ipn` riêng. Backend không tự thay đổi cấu hình webhook toàn merchant. Company cần `status=Active`, `active=1`, hạn mức nhận thông báo hợp lệ. Kiểm tra các cấu hình/quyền này với SePay; tạo company bằng API không thay thế việc cấp hạn mức dịch vụ.

Local cần tunnel HTTPS hoặc môi trường sandbox có endpoint công khai. Sau khi bật cấu hình, khởi động lại API để nạp worker. Cấu hình production, phí, ngân hàng hỗ trợ, quyền truy cập và sandbox thực tế cần được xác nhận với SePay trước khi nhận tiền thật.

Ở môi trường khác, áp dụng migration trước khi chạy phiên bản code này:

```powershell
dotnet ef database update --project VYGO_BE/VYGO_BE --startup-project VYGO_BE/VYGO_BE -- --environment Development
```

Chọn đúng environment/connection string của nơi triển khai. Không dùng database ứng dụng để làm database test.

## Vận hành

- Inbox retry tối đa 8 lần, có backoff; lỗi quá ngưỡng vào `DeadLetter` để Admin thử lại. Giao dịch cần xem xét không được tự thử phân bổ bằng mã/tài khoản khác.
- Job lấy danh sách giao dịch có phân trang, chạy theo từng company và checkpoint đã lưu, chồng lấn 1 ngày. Lần đầu lấy từ yêu cầu thanh toán sớm nhất hoặc 7 ngày gần nhất khi chưa có yêu cầu. Checkpoint chỉ tiến khi toàn bộ dữ liệu đã vào inbox; downtime không bị cắt về một cửa sổ lookback cố định.
- Phụ thuộc thời gian lưu dữ liệu và khả năng đồng bộ bù của SePay/ngân hàng. Dữ liệu ngoài retention hoặc phát sinh khi ngân hàng đã ngắt kết nối cần đối chiếu riêng.
- Outbox có thể phát lại thông báo khi tiến trình dừng giữa gửi và đánh dấu đã gửi. Frontend chỉ đọc lại trạng thái, không cộng tiền từ sự kiện nên không nhân đôi số dư.
- QR dùng URL VietQR được backend tạo từ snapshot tài khoản và phần tiền còn phải trả. Nếu ảnh QR không tải được, người dùng vẫn có số tài khoản, chủ tài khoản, số tiền và mã để chuyển khoản. Dịch vụ ảnh QR nhận các trường đó khi tải ảnh.
- Chỉ Buyer và chủ tài khoản Seller được nhận tín hiệu trực tiếp; quyền team vẫn được kiểm tra khi đọc REST, cập nhật theo polling. Hub không cho client tự đăng ký nhóm của bên khác; JWT hết hạn đóng kết nối, heartbeat kiểm tra phiên bằng hub filter hiện có.

## Giới hạn phạm vi

Đợt chưa kích hoạt/chưa đến hạn, thiếu lịch đã thống nhất, tài khoản không hoạt động và ngoại tệ không tự cấp QR. Vẫn có lối ghi nhận thủ công trong phần chi tiết. Hoàn tiền, tranh chấp và thu phí hoa hồng Seller → VYGO tiếp tục theo luồng riêng hiện có; module này tự nhận diện tiền hàng Buyer → Seller. Không tự chi hộ hoặc tự rút tiền hoàn từ tài khoản Seller.

Xác minh hồ sơ VYGO và kết nối tài khoản qua SePay là điều kiện kích hoạt; module không thực hiện một dịch vụ độc lập để xác minh pháp lý tên chủ tài khoản. Kết nối thật chưa được kiểm tra do chưa có credential/môi trường SePay của dự án.

## Kiểm chứng

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj -c Release -m:1 --filter 'FullyQualifiedName~BankPayments|FullyQualifiedName~BankAccounts|FullyQualifiedName~BankHubPayload|FullyQualifiedName~PaymentSchedule|FullyQualifiedName~SalesPaymentProof|FullyQualifiedName~CommissionTiming'
dotnet ef migrations has-pending-model-changes --project VYGO_BE/VYGO_BE --startup-project VYGO_BE/VYGO_BE -- --environment Development
cd VYGO_FE
npm run build
```

Kiểm thử tích hợp SQL sử dụng database ngẫu nhiên `VYGO_AuthTests_<guid>` do fixture tạo/xóa. Bộ tập trung có 29 bài đạt: 9 bài ngân hàng mới và 20 bài lịch thanh toán/bằng chứng/phí hiện có. Bao gồm chuyển thiếu/dư, webhook trùng và đồng thời, nhiều Seller/tài khoản, chặn quyền khác Seller, mã sai, debit, thời gian hiệu lực, lịch thay đổi, khai báo thủ công trùng và kích hoạt tài khoản chỉ từ API provider.

Với Vite đang chạy ở cổng 5176:

```powershell
node scripts/bank-payments-browser-smoke.mjs
```

Smoke test dùng API giả lập, không tạo giao dịch thật: tự cấp QR khi mở tab, cập nhật nhận một phần/đủ tiền qua REST fallback, dùng lại yêu cầu, che số tài khoản Seller, đổi mặc định, tra cứu khoản dư của Admin, viewport 1440/768/375/320 px, không có lỗi JavaScript. Ảnh QA nằm ở `.local/bank-*.png` (không đưa vào Git).

Kiểm tra hồi quy toàn backend: **549/550 đạt**. Bài `RfqNumberMigrationTests.GlobalUpgrade_ReassignsOnlyDuplicates_PreservesLinks_AndRejectsDuplicateNumbers` hiện thất bại khi hạ schema về `PasswordResetCodes` rồi ghi model `ApplicationUser` mới có `BusinessSuspended` và `SellerStatusBeforeSuspension`. Hai cột này chỉ xuất hiện ở migration `AddBusinessModeration` về sau; test cũ chưa tạo dữ liệu theo schema lịch sử. Module ngân hàng không thay đổi các cột này hoặc bài test đó.

## Tài liệu SePay đã đối chiếu

- [IPN: payload, Authorization Apikey, response và retry](https://developer.sepay.vn/vi/bankhub/thong-bao-bien-dong-so-du)
- [Webhook sự kiện: X-Secret-Key và cấu hình](https://developer.sepay.vn/vi/bankhub/api/api-webhook/cap-nhat-webhook)
- [Hosted Link](https://developer.sepay.vn/vi/bankhub/api/link-token/tao-link-token)
- [Danh sách tài khoản](https://developer.sepay.vn/vi/bankhub/api/tai-khoan-ngan-hang/danh-sach-tai-khoan)
- [Danh sách giao dịch và phân trang](https://developer.sepay.vn/vi/bankhub/api/api-giao-dich/danh-sach-giao-dich)
- [Tạo company](https://developer.sepay.vn/vi/bankhub/api/cong-ty/tao-cong-ty)
