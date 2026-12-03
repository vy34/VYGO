# Email giới thiệu nông sản mới

## Luồng sử dụng

- Buyer tích checkbox ngay dưới ngành hàng tại bước 2 “Nhu cầu tìm nguồn hàng” trong `/buyer/onboarding`. Mặc định không tích; checkbox là tùy chọn, không bắt buộc để hoàn tất. Email mặc định gửi tới địa chỉ đăng nhập của Buyer và dùng ngôn ngữ giao diện tại lúc đăng ký. Buyer có thể xác minh địa chỉ khác trong mục “Email nhận bản tin” ở trang tài khoản.
- Trường “Email liên hệ” trong onboarding dành cho trao đổi mua hàng và báo giá. Địa chỉ nhận bản tin được quản lý riêng.
- Giá trị checkbox được lưu trong bản nháp và hiển thị tại bước xem lại; đăng ký chỉ có hiệu lực khi hoàn tất hồ sơ thành công. Subscription và hồ sơ được lưu trong cùng transaction. Lưu bản nháp hoặc hoàn tất bị lỗi không bật nhận email. Buyer có thể sửa qua `/buyer/onboarding?edit=1`, bỏ tích rồi hoàn tất để tắt nhận tin.
- Khi sửa hồ sơ đã hoàn tất, đọc trạng thái đăng ký đang có trên server để phản ánh cả việc hủy đăng ký bằng email. Nếu Buyer không thay đổi checkbox, thao tác sửa thông tin khác không ghi đè subscription, tránh bật lại từ một bản nháp cũ.
- Ngành hàng phù hợp gồm ngành hàng trong onboarding Buyer đã hoàn tất, ngành hàng của sản phẩm catalog trong yêu cầu báo giá đã gửi và ngành hàng được lưu trên dòng đơn mua đã hoàn tất có số lượng thực nhận dương. Bỏ qua yêu cầu báo giá nháp hoặc đã hủy, báo giá của Seller, đơn chưa hoàn tất và đơn đã mở lại. Yêu cầu chỉ nhập tên hàng không tạo tín hiệu nếu thiếu liên kết sản phẩm catalog.
- Khi hoàn tất đơn hàng, `SalesLine.PurchasedCategoryCode` lưu lại ngành hàng của sản phẩm tại thời điểm đó. Thay đổi sản phẩm sau này không viết lại ngành hàng đã mua.
- Lần đầu Seller công khai sản phẩm, marker `Product.FirstPublishedAt` và các dòng hàng đợi cho Buyer phù hợp được ghi trong cùng lần `SaveChanges`. Chỉ Buyer đã bật nhận tin tại thời điểm công khai được đưa vào hàng đợi. Sửa, ẩn rồi công khai lại không gửi lại; bật nhận tin sau đó không nhận bù catalog cũ.
- Mặc định sau 09:00 giờ Việt Nam (UTC+7), worker gom các sản phẩm từ trước 00:00 hôm đó, tối đa 100 sản phẩm/bản tin và một bản tin/Buyer/ngày. Sản phẩm dư chờ ngày sau. Worker chạy mỗi phút, xử lý từng lượt có giới hạn; khi khởi động lại có thể gửi bản tổng hợp sau giờ dự kiến.
- Không tạo thêm bản tin khi Buyer còn bản tin đang chờ/thử lại hoặc đã gửi thành công trong ngày. Bản tin cũ gửi thành công sau lần thử lại cũng chiếm hạn mức ngày đó.
- Trước mỗi lần gửi/thử lại, kiểm tra Buyer còn đồng ý nhận tin, token đồng ý và email tài khoản còn khớp, tất cả sản phẩm và gian hàng vẫn công khai. Bản tin không còn phù hợp bị hủy. Với bản tin đã thử gửi, giữ nguyên nội dung và không tách lại các sản phẩm còn hiển thị, vì lần gửi trước có thể đã được dịch vụ chấp nhận.
- Tắt nhận tin hủy các dòng/bản tin đang chờ. Liên kết trong email mở trang xác nhận; GET không thay đổi dữ liệu để tránh trình quét email vô tình hủy đăng ký. POST hủy đăng ký không cần đăng nhập, hỗ trợ `List-Unsubscribe`/one-click. Bật lại tạo token mới, nên liên kết cũ không thể hủy đồng ý mới. Một yêu cầu đã được chuyển ra dịch vụ email không thể thu hồi.
- API lịch sử trả 20 bản tin gần nhất, gồm chờ, thử lại, đã chuyển dịch vụ, thất bại, đã hủy và chưa xác định kết quả. `Sent` nghĩa là Resend chấp nhận yêu cầu, chưa xác nhận đã tới inbox. Không có webhook thống kê mở email/bounce trong phạm vi này.

## Cấu hình và vận hành

### Gửi thử khi đang chạy localhost

Đã thêm `scripts/Send-ProductEmailTest.ps1` để gửi một email kiểm tra riêng qua Resend, không khởi động worker và không gửi bản tin cho Buyer. Script đọc API key từ biến môi trường hoặc user-secrets hiện có, không ghi key vào mã nguồn. Có thể chạy từ thư mục gốc:

```powershell
.\scripts\Send-ProductEmailTest.ps1 -Recipient 'email-dang-ky-resend-cua-ban@example.com'
```

Địa chỉ gửi thử là `VYGO <onboarding@resend.dev>`. Khi chưa xác minh tên miền, dùng email người nhận đã đăng ký tài khoản Resend theo [giới hạn gửi thử của Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain). Liên kết trong email dùng frontend `http://localhost:5174` và backend `http://localhost:5278`, chỉ sử dụng được trên máy đang chạy VYGO.

Đã gửi một email thử theo yêu cầu người dùng; Resend trả HTTP thành công và email ID. Chưa xác nhận email đã tới inbox. User-secrets local đã có địa chỉ gửi thử và URL localhost; `ProductEmail:Enabled=false` để không phát bản tin tự động. Worker vẫn yêu cầu URL HTTPS khi bật gửi bản tin; script thử độc lập không thay đổi yêu cầu này. Nếu kết nối bị gián đoạn, dùng lại `-RequestId` được báo trong lỗi để thử lại cùng yêu cầu, tránh gửi trùng.

### Bật bản tin cho Buyer

Đã có migration `20261116032857_ProductEmailDigests`, tạo ba bảng subscription/queue/digest, thêm marker công khai và ngành hàng đã mua. Migration đã áp dụng trên database local. Khi triển khai môi trường khác, chạy migration bằng quy trình triển khai hiện tại rồi khởi động lại backend.

Catalog tồn tại trước migration (kể cả bản nháp cũ) được coi là mốc ban đầu, không phát email mới khi công khai lại. Lịch sử mua cũ có liên kết sản phẩm được backfill bằng ngành hàng hiện tại của sản phẩm; không thể khôi phục chắc chắn ngành hàng trong quá khứ. Import catalog quản trị cũng được coi là dữ liệu khởi tạo, không kích hoạt chiến dịch email.

Mẫu cấu hình nằm trong `VYGO_BE/VYGO_BE/appsettings.example.json`. Worker mặc định tắt. Cấu hình bằng secret/environment, không commit API key:

| Biến môi trường | Giá trị |
| --- | --- |
| `ProductEmail__Enabled` | `true` khi đã sẵn sàng gửi thật |
| `ProductEmail__ApiKey` | API key Resend có quyền gửi |
| `ProductEmail__From` | Ví dụ `VYGO <news@ten-mien-da-xac-minh>` |
| `ProductEmail__WebsiteUrl` | HTTPS origin/path công khai của frontend, không có query/fragment |
| `ProductEmail__PublicApiUrl` | HTTPS origin/path công khai của backend, để mở/hủy đăng ký từ email |
| `ProductEmail__SendHourVietnam` | Mặc định `9`, số nguyên 0–23 |

Chưa cấu hình hoặc `Enabled=false`: vẫn lưu nhu cầu, subscription và hàng đợi, không gọi dịch vụ gửi. Không dùng `localhost` làm URL trong email thật. Sau khi cấu hình cần khởi động lại backend. Chưa thực hiện gửi email thật trong quá trình kiểm thử.

IIS của `vygo.id.vn` đã bật worker, gửi từ `VYGO <news@vygo.id.vn>` lúc 09:00 giờ Việt Nam. Link sản phẩm và link hủy đăng ký dùng cùng tên miền HTTPS. Resend đã chấp nhận thư mô phỏng của cấu hình này.

`IProductDigestSender` là adapter có thể thay thế. Adapter hiện tại gọi Resend bằng HTTP, đặt `Idempotency-Key` theo digest ID và lưu nguyên payload trước lần đầu gửi. Lỗi mạng, timeout, HTTP 408/409/429/5xx được thử lại với thời gian chờ tăng dần; lỗi khác chuyển `Failed`. Sau 23 giờ kể từ lần thử đầu, bản tin còn chưa xác nhận chuyển `Unknown`, không tự gửi tiếp vì [Resend chỉ giữ khóa chống trùng trong 24 giờ](https://resend.com/docs/dashboard/emails/idempotency-keys). Cần đối chiếu với dịch vụ email khi xử lý trạng thái này; không tạo lại yêu cầu mới một cách tự động.

Worker giữ SQL Server application lock theo session để chỉ một instance xử lý hàng đợi tại một thời điểm. Unique indexes `(BuyerId, ProductId)` và `(BuyerId, Day)` bảo vệ việc tạo trùng. Không giữ database transaction trong lúc chờ HTTP. Không ghi body lỗi từ provider vào lịch sử.

API:

- `GET/PUT /api/v1/product-emails`: chỉ Buyer, lấy/lưu tùy chọn của chính tài khoản JWT.
- `GET /api/v1/product-emails/history`: chỉ lịch sử của Buyer đang đăng nhập; không trả payload, email người khác hoặc token hủy đăng ký.
- `GET/POST /api/v1/product-emails/unsubscribe/{token}`: xác nhận/hủy đăng ký bằng token ngẫu nhiên 256 bit; trang có CSP và `Referrer-Policy: no-referrer`.

## Kiểm chứng

- 28 bài kiểm thử email sản phẩm đạt, gồm yêu cầu báo giá đã gửi, yêu cầu nháp hoặc đã hủy, ngành hàng đã mua, đồng ý nhận thư, lần công khai đầu tiên, gom bản tin, thử lại và hủy đăng ký.
- Build .NET và frontend đạt; EF xác nhận model khớp migration.
- Sau khi chuyển checkbox vào onboarding: 31/31 ca thuộc `ProductEmails_*`, `ProductDigestSenderTests` và các ca Buyer onboarding đạt. Có kiểm tra lưu nháp chưa bật nhận tin, lưu consent cùng hoàn tất hồ sơ, hồ sơ không hợp lệ và không ghi đè hủy đăng ký từ draft cũ. Không cần migration mới. Backend đang chạy cần khởi động lại để nhận phần lưu consent trong API hoàn tất.
- Các ca `ProductEmails_*` chạy trên SQL Server kiểm tra quyền/ownership, opt-in, matching, first publication/republication, gom nhiều sản phẩm, nội dung retry không đổi, kiểm tra sản phẩm/gian hàng, hủy đăng ký và token cũ, hết thời hạn chống trùng, lỗi vĩnh viễn, lịch theo ngày/giờ Việt Nam, ngành hàng từ đơn đã hoàn tất và khóa xử lý giữa hai worker đồng thời. Có ca hoàn tất đơn qua luồng giao dịch thật rồi sửa ngành hàng sản phẩm để kiểm tra snapshot vẫn giữ nguyên.
- `ProductDigestSenderTests` dùng HTTP handler giả lập để kiểm tra khóa chống trùng, payload không đổi và phân loại lỗi HTTP 400/403/429/503; không gọi mạng/gửi email thật.
- Lượt regression Catalog/SalesWorkflow: 168/169 đạt. Ca `MarketplaceColumnFilters_KeepSellerAndBuyerSeparate_AndRequireAdmin` bị dữ liệu đơn hàng dùng chung làm kết quả có hai dòng; chạy riêng ca này đạt. Không sửa logic lọc đơn hàng trong thay đổi email.
- `scripts/product-emails-browser-smoke.mjs`: API giả lập, kiểm tra checkbox ở onboarding, lưu/tải lại bản nháp, hoàn tất thất bại/thử lại, trạng thái sau hủy đăng ký, lỗi tải subscription/thử lại, đã bỏ khối email khỏi tài khoản, VI/EN, desktop và 320/390px. Ảnh tại `.local/onboarding-product-emails-{vi,en}-{1440,390,320}.png`.
