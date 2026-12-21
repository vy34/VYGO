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
8. Trang đối soát ngân hàng riêng của admin đã được gỡ khỏi giao diện theo yêu cầu. Đường dẫn cũ `/admin/banking` chuyển sang `/admin/commissions`. Backend tiếp tục lưu các giao dịch cần kiểm tra và sự kiện lỗi để phục vụ tra soát.

Luồng hiện tại chốt lịch thanh toán trên **Order**. Vì vậy yêu cầu và phiếu thu được gắn vào Order, giữ nguyên chuỗi RFQ → báo giá/hợp đồng → đơn. Không tạo một hệ thống số dư song song với `OrderMoney` và `PaymentScheduleCalculator`.

## Seller thanh toán hoa hồng cho VYGO — 24/11/2026

- Tab **Thanh toán hoa hồng** của admin hiển thị công nợ theo đơn, gồm cả đơn chưa thanh toán/chưa gửi minh chứng, thanh toán một phần, chờ xác nhận, chờ chính sách và đã tất toán. Mỗi đơn có một dòng với người bán, tổng hoa hồng, đã thu và còn phải thu; có lọc người bán/trạng thái và phân trang. **Lịch sử / Duyệt thanh toán** mở phiếu của đúng đơn, giữ thao tác xác nhận/từ chối minh chứng và cập nhật lại số dư sau khi duyệt.
- Admin mở **Chính sách & đối soát hoa hồng → Tài khoản nhận phí** (`/admin/commissions?tab=bank`), kết nối tài khoản ngân hàng của VYGO qua Hosted Link, rồi bấm **Dùng tài khoản đã liên kết mặc định để nhận hoa hồng**. Tài khoản được lấy từ API Bank Hub, không cần nhập lại số tài khoản. Sau Hosted Link, admin trở lại đúng tab này. Chỉ admin được quản lý tài khoản của VYGO; các admin dùng chung một company nhận hoa hồng, tách với company của seller.
- Seller bấm **Thanh toán hoa hồng** trên đơn đã hoàn tất hoặc trong danh sách hoa hồng. Nếu tài khoản VYGO sẵn sàng và tiền tệ là VND, popup cấp QR với số còn phải trả và nội dung `VYGO HH <số đơn> <mã duy nhất>`. Chuyển đúng QR/nội dung; không cần tải minh chứng hoặc chờ admin duyệt.
- IPN, inbox chống trùng, worker đối soát và cơ chế đồng bộ bù dùng chung với thanh toán tiền hàng. Yêu cầu `Purpose=Commission` tạo `MarketplaceCommissionReceipt`, `CommissionPayment/Confirmed` và `CommissionBankAllocation` trong cùng transaction; không tạo phiếu thu tiền hàng hay cộng vào số tiền buyer đã trả. Lịch sử ghi rõ nguồn xác nhận từ ngân hàng.
- Chuyển nhiều lần cập nhật `PartiallyPaid` và QR theo phần còn thiếu; đủ phí chuyển `Paid` và ngừng hiển thị QR. Chuyển dư chỉ ghi nhận phần còn nợ, lưu phần dư vào dữ liệu giao dịch cần kiểm tra. Tài khoản sai, thời điểm ngoài hiệu lực, đơn mở lại sau hoàn tiền hoặc minh chứng thủ công đang chờ duyệt đều vào diện kiểm tra. Xác nhận thủ công không được dùng lại ID giao dịch đã phân bổ tự động.
- Thông báo và outbox gửi cho seller và admin; không gửi thông tin hoa hồng cho buyer. Popup cập nhật qua SignalR và polling 5 giây, và đọc lại danh sách khi đóng. Tài khoản chưa kết nối, dịch vụ tắt hoặc ngoại tệ USD/EUR tiếp tục dùng luồng minh chứng thủ công.
- Áp dụng migration `20261124053353_AddAutomaticCommissionPayments` trước khi chạy backend mới. Hai cột `Purpose` được điền `Order` cho dữ liệu cũ, giữ nguyên khả năng đối soát yêu cầu tiền hàng đã cấp. Không cần thêm khóa webhook; tài khoản VYGO phải được liên kết trong cùng dịch vụ Bank Hub đang sử dụng.

Kiểm chứng: 5 test tích hợp `CommissionBank_*` bao gồm chuyển thiếu/dư, IPN lặp, quyền truy cập, tài khoản/thời điểm sai, đối soát thủ công, đơn mở lại, quyền riêng tư với buyer và liên kết tài khoản admin. Hai test `BankHubLinkTests` xác nhận URL quay về sau liên kết theo đúng vai trò. Bộ hồi quy banking/commission: 93/93 đạt. `scripts/commission-ledger-browser-smoke.mjs` kiểm tra QR tự động, chuyển một phần/đủ, không gửi minh chứng, không cấp trùng yêu cầu, cấu hình tài khoản admin và giao diện desktop/mobile bằng API giả lập. Build frontend đạt; migration đã áp dụng vào database local của dự án. Chưa thử chuyển tiền thật qua ngân hàng.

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

## SePay Webhooks Live cho tiền hàng

VYGO có thể nhận chuyển khoản thật của nhiều Seller bằng SePay Webhooks Live. Mỗi Seller có một tài khoản nhận mặc định do quản trị viên cấu hình trên backend. Seller liên kết tài khoản chính trong **Live** tại `my.sepay.vn`. SePay API v2 xác minh trạng thái, số tài khoản và ngân hàng trước khi VYGO cấp QR. Luồng này phục vụ tiền hàng VND và sử dụng tài khoản nhận trực tiếp có hỗ trợ báo tiền vào, ví dụ MBBank.

1. Seller liên kết ngân hàng trên dashboard SePay Live. Tạo API Token tại **Cấu hình Công ty → API Access**. SePay API v2 dùng token này để đọc tài khoản và giao dịch. Tra UUID của tài khoản từ `GET https://userapi.sepay.vn/v2/bank-accounts`.
2. Quản trị viên đối chiếu tài khoản với Seller. Dùng **ID người dùng Seller trong VYGO**. Có thể xem trường `user.id` trong phản hồi `POST /api/v1/auth/login` ở tab Network của trình duyệt khi Seller đăng nhập. Thêm các biến dưới đây vào cấu hình của backend chạy IIS. Lặp ba biến theo Seller cho mỗi đơn vị. Lưu token và khóa webhook ở cấu hình máy chủ.

   ```text
   SePayWebhooks__Enabled=true
   SePayWebhooks__Sellers__<SELLER_USER_ID>__BankAccountId=<UUID tài khoản SePay API v2>
   SePayWebhooks__Sellers__<SELLER_USER_ID>__ApiToken=<API Token v2 của SePay Live>
   SePayWebhooks__Sellers__<SELLER_USER_ID>__WebhookApiKey=<khóa riêng của webhook Seller>
   ```

3. Deploy frontend và backend. Khi IIS đang chạy Bank Hub Sandbox, đặt `BankHub__Enabled=false` trên site thu tiền thật rồi recycle application pool. Luồng Webhooks Live của Seller có cấu hình dùng tài khoản đã xác minh từ API v2, kể cả Seller từng mở Hosted Link Sandbox. Cấu hình này dùng các bảng thanh toán hiện có.
4. Tại SePay Live, tạo webhook HTTPS `https://vygo.id.vn/api/webhooks/sepay/transactions/<SELLER_USER_ID>`. Chọn **Tiền vào**, đúng tài khoản, JSON, xác thực **API Key**, dùng cùng khóa ở bước 2 và bật gửi lại khi lỗi. Chọn gửi mọi giao dịch tiền vào của tài khoản để VYGO đọc mã từ nội dung chuyển khoản.
5. Đăng nhập Seller và mở **Ngân hàng nhận tiền** để kiểm tra tài khoản hiện **Đang kết nối** và **Mặc định**. Đăng nhập Buyer, mở QR của đợt cọc và chuyển khoản nhỏ theo QR. Kiểm tra app ngân hàng báo thành công, SePay gửi IPN và VYGO tự ghi một phiếu thu với nguồn `SePay Webhooks`.

Webhook được lưu trước khi trả HTTP 200. VYGO tra lại giao dịch từ API v2 Live theo tài khoản, số tiền, thời điểm và mã tham chiếu ngân hàng, sau đó dùng UUID của giao dịch đã xác minh để ghi nhận đúng một lần. Nếu màn hình còn chờ sau khi chuyển tiền, xem lịch sử webhook trên SePay và gửi lại giao dịch đó khi cần. Sự kiện không tra được sẽ xuất hiện trong hàng đợi lỗi ngân hàng của backend sau khi hết số lần thử.

Tài liệu tham chiếu [SePay Webhooks](https://developer.sepay.vn/vi/sepay-webhooks/tao-webhook), [API Token v2](https://developer.sepay.vn/vi/sepay-api/v2/tao-api-token), [API tài khoản](https://developer.sepay.vn/vi/sepay-api/v2/tai-khoan-ngan-hang/danh-sach) và [API giao dịch](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach).

## Cấu hình để bật Bank Hub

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

Khởi động backend sẽ từ chối bật module nếu thiếu các khóa cần thiết hoặc redirect không phải HTTPS. Riêng môi trường **Development** cho phép HTTP với địa chỉ loopback (`localhost`, `127.0.0.1`, `[::1]`); ví dụ `http://localhost:5174/seller/banking` để test local mà không cần tên miền. Ngoại lệ này không áp dụng cho URL IP LAN, URL công khai hoặc môi trường Production/Staging. `BaseUrl` có thể thay bằng endpoint sandbox chính thức được SePay cung cấp cho môi trường thử nghiệm.

### Tránh lỗi 401 khi kiểm thử sandbox

Để debug bằng Visual Studio, chọn profile **bankhub-sandbox** cạnh nút Run/F5. Profile bật BankHub và cố định endpoint SePay sandbox, dùng cổng API `http://localhost:5278` như frontend/Postman local. Các profile `http`, `https` và `IIS Express` không tự bật BankHub.

Trước lần chạy đầu, nhấp phải project backend **VYGO_BE → Manage User Secrets** và lưu đủ các khóa `BankHub:ClientId`, `BankHub:ClientSecret`, `BankHub:IpnApiKey`, `BankHub:EventSecretKey`, `BankHub:CompletionRedirectUri`. Giữ nguyên khóa IPN gốc đã lưu và các cấu hình khác đang có; khi test local có thể đặt `BankHub:CompletionRedirectUri` thành `http://localhost:5174/seller/banking`. Đây là URL trình duyệt quay về sau khi liên kết ngân hàng, không phải URL nhận webhook. Postman gửi IPN trực tiếp tới `http://localhost:5278/api/webhooks/sepay/ipn` không cần tunnel; SePay gửi webhook tới backend local vẫn cần tunnel công khai. Không đưa secret vào `launchSettings.json`. Biến `$env:BankHub__...` nhập trong một terminal chỉ tồn tại ở tiến trình đó và các tiến trình con, không tự truyền sang Visual Studio đang mở; đóng terminal sẽ mất các giá trị chưa lưu. Dừng phiên debug cũ rồi chạy lại bằng profile sandbox sau khi cấu hình.

`sepay bankhub ipn get`, kể cả `--json`, có thể trả `api_key` đã che. Không dùng giá trị này làm `BankHub:IpnApiKey` và không so sánh hai giá trị đã che để kết luận khóa khớp. Tự tạo một khóa ngẫu nhiên, lưu bản gốc trong user-secrets và đặt chính bản gốc đó ở SePay bằng `ipn set --api-key -` qua stdin. Kiểm tra `accounts_updated` bằng `accounts_total` để bảo đảm tài khoản đã liên kết cũng được cập nhật. Không ghi khóa vào log, Git hoặc ảnh kiểm thử.

Backend từ chối khởi động nếu `ClientSecret`, `IpnApiKey` hoặc `EventSecretKey` là giá trị đã che; xác thực webhook cũng từ chối khóa đã che ngay cả khi request gửi đúng chuỗi hiển thị đó. Biến môi trường thông thường có ưu tiên cao hơn user-secrets, nên terminal còn giữ khóa cũ phải được cập nhật khi xoay khóa.

Để chạy local sandbox với khóa đã lưu, dừng backend rồi chạy **trong terminal đã có các biến BankHub còn lại**:

```powershell
& E:\VYGO\scripts\Start-BankHubSandbox.ps1
```

Script ưu tiên các giá trị BankHub lưu trong user-secrets, lấy các giá trị còn thiếu từ terminal hiện tại và buộc base URL sang sandbox trước khi khởi động. Không tạo hay hiển thị secret. Nếu thiếu cấu hình, script dừng và nêu đúng tên khóa còn thiếu.

Kiểm chứng sau khi đổi khóa cần có yêu cầu thực tế từ SePay qua endpoint công khai; một request tự gửi với cùng giá trị cấu hình chỉ xác nhận backend đang dùng giá trị đó. Với giao dịch sandbox test riêng, kiểm tra HTTP 200 trong lịch sử nhận, inbox được xử lý và `webhook_success` ở SePay. Gửi lại cùng `transaction_id` không được tạo thêm phiếu thu hoặc cộng tiền vào đơn. Sai khóa vẫn phải trả 401. Nội dung không khớp đơn phải vào diện kiểm tra, không tự phân bổ tiền.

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

Xác minh hồ sơ VYGO và kết nối tài khoản qua SePay là điều kiện kích hoạt; module không thực hiện một dịch vụ độc lập để xác minh pháp lý tên chủ tài khoản. Kết nối sandbox đã được kiểm chứng trực tiếp với SePay qua IPN công khai. Production và giao dịch ngân hàng thật chưa được kiểm chứng.

## Kiểm chứng

Kiểm chứng IPN sandbox trực tiếp ngày 23/11/2026 sau khi thay khóa gốc: SePay tự gửi giao dịch test 1 VND qua ngrok tới VYGO, HTTP 200, `webhook_success=1`; khóa trong header thực tế khớp khóa gốc đã lưu. Inbox được xử lý sau khoảng một giây, không cần lượt đồng bộ dự phòng. Gửi lại nguyên payload hai lần vẫn chỉ có một inbox và một giao dịch. Nội dung test riêng vào `ReviewRequired/PAYMENT_CODE_UNMATCHED`, không tạo phiếu thu và không phân bổ vào đơn. Đợt cọc đã thanh toán vẫn giữ số nhận 84.446 VND, dư nợ đợt 0, một phiếu thu. Khóa đã che vẫn bị từ chối 401.

Bộ kiểm thử tập trung cho ngân hàng và kiểm tra cấu hình: **41/41 đạt**, không bỏ qua bài nào. Gồm các trường hợp ngăn dùng khóa đã che lúc khởi động và xác thực webhook, thay khóa, giao dịch trùng/đồng thời, đối soát và giới hạn tài khoản.

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj -c Release --no-restore --filter 'FullyQualifiedName~BankPayments|FullyQualifiedName~BankAccounts|FullyQualifiedName~BankHubPayload|FullyQualifiedName~SePayBankHubClient|FullyQualifiedName~BankHubConfiguration'
```

Để thử IPN trực tiếp bằng Postman, import `scripts/postman/VYGO-BankHub.postman_collection.json` và `scripts/postman/VYGO-local-sandbox.postman_environment.json`, chọn environment **VYGO local sandbox**. Điền `ipnApiKey` bằng khóa gốc trong user-secrets, `transferMemo` bằng nội dung đầy đủ của đợt chưa thanh toán đã mở QR và `amount` bằng số VND không có dấu phân cách. Tài khoản mẫu đã điền sẵn cho sandbox hiện tại; thay nếu Seller dùng tài khoản khác. Không dùng lại đơn đã Paid để mong cộng thêm tiền.

Request 01 tạo ID/thời gian mới mỗi lần Send; request 02 giữ nguyên toàn bộ body và ID của request 01 để thử chống ghi nhận trùng; request 03 dùng khóa sai và phải trả 401. HTTP 200 chỉ xác nhận inbox đã nhận, cần kiểm tra số tiền/trạng thái trên VYGO. Collection không chứa khóa thật và không tạo giao dịch ở SePay. Muốn thử cả đường SePay → ngrok → VYGO, dùng `sepay bankhub sandbox simulate-transaction` với đúng tài khoản, số tiền và nội dung trên yêu cầu thanh toán.

Các lệnh kiểm chứng phạm vi rộng hơn:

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
