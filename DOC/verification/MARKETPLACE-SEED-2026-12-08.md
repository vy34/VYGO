# Dữ liệu seller/buyer, giá, cấp xác minh và lịch sử giao dịch để demo và kiểm thử tải — 08/12/2026

Database VYGO local đã có thêm:

- 14 seller và 27 buyer, tổng 41 tài khoản đăng nhập được. Mỗi seller có ít nhất 5 sản phẩm, tổng 85 sản phẩm, sản phẩm nào cũng có ảnh và giá.
- Logo cho cả 19 doanh nghiệp, gồm 14 seller seed và 5 nhà cung cấp catalog cũ (Vinamilk, TH, Acecook, Trung Nguyên, Cholimex).
- Cấp xác minh demo L1, L2 hoặc L3 cho 19 doanh nghiệp đó.
- Ảnh và giá cho 25 sản phẩm catalog cũ.
- 1.262 đơn mua hàng giữa buyer và seller seed, từ 01/2025 đến 12/2026, đủ chuỗi chứng từ.

Database local hiện có 23 seller, 143 sản phẩm và 1.280 đơn. Chỉ còn một sản phẩm thiếu giá và ảnh: sản phẩm của Lộc Trời, thuộc tài khoản người dùng thật nên không chỉnh.

Tất cả là doanh nghiệp thật đang hoạt động. Tên pháp lý, mã số thuế, địa chỉ và trạng thái "NNT đang hoạt động" được đối chiếu ngày 08/12/2026 qua tra cứu mã số thuế công khai (`api.vietqr.io/v2/business/{mst}`, dữ liệu Tổng cục Thuế). Tên, mô tả, quy cách, giá niêm yết, ảnh sản phẩm và logo lấy từ website chính thức của từng doanh nghiệp.

**Đây là dữ liệu trình diễn nội bộ, không đưa lên môi trường vận hành.** Nó không có nghĩa là các doanh nghiệp này đăng ký hoặc được VYGO xác minh. Cấp L1–L3 được gán ngẫu nhiên. Các đơn hàng là giao dịch giả lập, không phải giao dịch thật giữa các doanh nghiệp.

## Tài khoản

| Vai trò | Email đăng nhập | Mật khẩu |
| --- | --- | --- |
| Seller | `seller-<MST>@seed.vygo.invalid` | giá trị `MarketplaceSeed:Password` khi chạy seed |
| Buyer | `buyer-<MST>@seed.vygo.invalid` | như trên |

Ví dụ `seller-1400112623@seed.vygo.invalid` (Vĩnh Hoàn), `buyer-0310471746@seed.vygo.invalid` (Bách Hóa Xanh). Miền `.invalid` là miền dành riêng nên không gửi được email nào và không chiếm hộp thư của doanh nghiệp thật. Email được đánh dấu đã xác nhận để đăng nhập ngay. Nhà cung cấp catalog cũ vẫn nằm trên tài khoản giữ chỗ `supplier-<MST>@catalog.vygo.invalid`.

## Seller

| Doanh nghiệp | MST | Sản phẩm | Cấp demo |
| --- | --- | --- | --- |
| CÔNG TY CỔ PHẦN BIBICA | 3600363970 | 6 | L1 |
| CÔNG TY CỔ PHẦN TẬP ĐOÀN CÀ PHÊ MÊ TRANG | 4200421073 | 6 | L3 |
| CÔNG TY CỔ PHẦN VĨNH HOÀN | 1400112623 | 6 | L3 |
| CÔNG TY CỔ PHẦN THỰC PHẨM HỮU NGHỊ | 0102109239 | 6 | L2 |
| CÔNG TY CỔ PHẦN SỮA ĐÀ LẠT | 5800000696 | 6 | L2 |
| CÔNG TY TNHH MTV TỔNG CÔNG TY SIMEXCO 2-9 ĐẮK LẮK | 6000234538 | 8 | L1 |
| TỔNG CÔNG TY LƯƠNG THỰC MIỀN NAM - CTCP (Vinafood II) | 0300613198 | 6 | L1 |
| CÔNG TY CỔ PHẦN HÀNG TIÊU DÙNG MASAN | 0302017440 | 6 | L2 |
| CÔNG TY CP THỰC PHẨM BÍCH CHI | 1400371184 | 6 | L2 |
| CÔNG TY CỔ PHẦN ĐỒ HỘP HẠ LONG | 0200344752 | 5 | L1 |
| CÔNG TY CỔ PHẦN SỮA HÀ NỘI | 0101218588 | 6 | L2 |
| CÔNG TY CỔ PHẦN SẢN PHẨM SINH THÁI (trà Cozy) | 0101341616 | 6 | L1 |
| CÔNG TY TNHH TÂM CHÂU | 5800234888 | 6 | L2 |
| CÔNG TY CỔ PHẦN TẬP ĐOÀN GIỐNG CÂY TRỒNG VIỆT NAM (Vinaseed) | 0101449271 | 6 | L3 |

Nhà cung cấp catalog cũ: Vinamilk L3, Acecook L3, Trung Nguyên L3, TH L1, Cholimex L1. Vinamit và Đồng Giao giữ L2 sẵn có. Nafoods (L2) và Lộc Trời (L3) là tài khoản người dùng thật nên không chỉnh.

### Giá

- 18 sản phẩm của Mê Trang, Simexco và Tâm Châu dùng giá bán lẻ niêm yết trên website doanh nghiệp.
- 67 sản phẩm còn lại dùng giá ước tính theo mức bán lẻ phổ biến của sản phẩm tương đương.
- Mỗi sản phẩm có thông số "Cơ sở giá tham khảo" ghi rõ giá là niêm yết hay ước tính.
- Giá ước tính không phải báo giá chính thức của seller.
- Dữ liệu nằm trong `referencePrice` và `priceBasis` của `marketplace-seed.json`.

### Logo

- Logo lấy từ header website chính thức: ảnh logo, hoặc SVG được render bằng Chrome headless với Vinamilk và Masan.
- Logo được cắt viền và căn giữa trên nền trắng 320×320 px, lưu JPEG trong `Data/marketplace-seed/logos/`.
- Seeder ghi logo vào `AvatarDataUrl` khi trường này còn trống.
- `logoSource` ghi URL nguồn, `logoSha256` dùng để kiểm tra file.

### Cấp xác minh demo

- Cấp được chọn cố định theo SHA-256 của MST, kết quả gồm 7 L1, 6 L2 và 6 L3.
- Mỗi cấp có một `VerificationCase` ở trạng thái Approved và một quyết định `System`.
- Lý do của quyết định ghi: "Dữ liệu demo nội bộ (marketplace seed): cấp Lx gán ngẫu nhiên để thử giao diện, không phải kết quả thẩm định."
- Phạm vi L3 công khai ghi `<ngành> · VN: Dữ liệu demo nội bộ (marketplace seed), không phải kết quả thẩm định thật.`
- Hạn hiệu lực: L2 hai năm, L3 một năm.
- Seeder chỉ gán cấp cho hồ sơ đang ở L0 và chưa có lịch sử xét duyệt.

## Sản phẩm catalog cũ

25 sản phẩm của Vinamilk, TH, Acecook, Trung Nguyên và Cholimex được thêm ảnh, giá và đơn vị chuẩn: boxes, packs hoặc pieces. Việc này đi qua quy trình có sẵn:

```powershell
python scripts/collect-catalog-price-media.py          # tải và chuẩn hóa ảnh, không ghi DB
./scripts/Import-SupplierPricesAndImages.ps1            # kiểm tra
./scripts/Import-SupplierPricesAndImages.ps1 -Apply     # ghi trong transaction, có backup
```

- Giá niêm yết:
  - TH: 39.100 đồng/lốc 4 hộp 180 ml, 43.700 đồng/hộp 1 L.
  - Trung Nguyên: theo cửa hàng trực tuyến cafe.net.vn, quy đổi theo hộp.
- Vinamilk, Acecook và Cholimex không công bố giá nên dùng giá ước tính.
- Sửa "Tương ớt Cholimex 270 g" thành 250 g theo trang sản phẩm chính thức.
- Đổi quy cách Green Farm Organic thành hộp 1 L cho khớp ảnh.
- Đã xem contact sheet: 25 ảnh khớp tên sản phẩm.
- Chạy lại importer trả về 0 thay đổi.

Thay đổi trong script:
- Thêm host ảnh được phép.
- Thêm `reviewedOn` riêng cho từng mục.
- Bỏ thông số "Nguồn tham khảo giá" khi giá ước tính không có nguồn so sánh công khai.
- Hỗ trợ `packaging` và `replaceText` để sửa tên và quy cách.
- Manifest giờ có 57 sản phẩm.

## Lịch sử giao dịch

`MarketplaceTradeSeeder` tạo đơn từ 01/01/2025 đến hôm nay giữa 27 buyer seed và 21 seller trên tài khoản giữ chỗ (seed và catalog). Không dùng tài khoản người dùng thật.

| Trạng thái | Số đơn |
| --- | --- |
| Closed (hoàn tất) | 1.113 |
| Accepted (đang giao hoặc chờ thanh toán) | 40 |
| AwaitingSeller (chờ seller xác nhận) | 5 |
| Cancelled | 55 |
| Declined | 49 |

Mỗi đơn có đủ chuỗi chứng từ theo đúng dạng luồng bán hàng ghi ra:
- RFQ, kèm snapshot và sự kiện.
- Báo giá Accepted, kèm `PublicationJson`.
- Đơn hàng, kèm sự kiện xác nhận, thanh toán, nhận hàng và hoàn tất.
- Phiếu thanh toán, giao hàng và nhận hàng.

Có ba loại điều khoản thanh toán:
- Trả trước 100%.
- Thanh toán trong 30 ngày sau khi nhận hàng.
- Đặt cọc 30%, thanh toán phần còn lại sau khi nhận hàng.

Dòng hàng có `ProductId` và `PurchasedCategoryCode`, nên có thể thống kê theo sản phẩm và theo ngành hàng.

Quy tắc mô phỏng:
- **Ghép buyer–seller theo ngành hàng.** Chuỗi bán lẻ, phân phối và F&B mua hàng tiêu dùng. Nhà sản xuất mua nguyên liệu: gạo theo tấn, cà phê hạt, tiêu, thủy sản đông lạnh, gelatin, trái cây IQF. Giống lúa chỉ bán cho nhà nhập khẩu.
- **Mùa vụ.**
  - Đơn tăng mạnh tháng 12–1 (Tết) và tháng 8–10.
  - Bánh Trung thu chỉ bán tháng 7–9.
  - Hộp quà Tết tập trung tháng 11–1.
  - Tiêu cao điểm tháng 3–5, cà phê hạt tháng 11–2.
  - Sữa và trà tăng vào mùa hè.
- **Tăng trưởng.** Số đơn năm 2026 cao hơn năm 2025.
- **Giá B2B.** Bằng 82–94% giá tham khảo, có trượt giá nhẹ theo thời gian. Đơn lớn được chiết khấu 2–3%. VAT 5% cho nông sản thô, 8% cho hàng chế biến.

Kết quả đơn hoàn tất:

| Năm | Đơn hoàn tất | Giá trị (tỷ đồng) |
| --- | --- | --- |
| 2025 | 517 | 183,3 |
| 2026 (đến 08/12) | 596 | khoảng 225 |

Theo ngành hàng: processed khoảng 109 tỷ, rice khoảng 91 tỷ, fruit khoảng 52 tỷ, other 46 tỷ, seafood 40 tỷ, pepper 35 tỷ, coffee 33 tỷ.

Dữ liệu cho thống kê admin:
- Mỗi seller có chính sách phí sàn 3–5% đã chấp nhận, ghi là dữ liệu demo.
- Mỗi đơn đã xác nhận có `MarketplaceCommissionAccount`. Đơn hoàn tất có thêm bút toán phí.
- Phí được ghi thu 2–10 ngày sau khi đơn hoàn tất, tham chiếu `DEMO-FEE-xxxxxx`. Chỉ các đơn hoàn tất trong 10 ngày gần nhất còn nợ phí: 11 đơn seed, khoảng 153 triệu đồng, cộng 3 đơn có sẵn của tài khoản thật.
- Khi chạy lại seed trên database đã có giao dịch, seeder ghi thu phí cho các đơn seed hoàn tất quá 10 ngày mà chưa thu (chỉ đơn của buyer seed).

Seeder dùng hạt ngẫu nhiên cố định nên kết quả lặp lại được. Bước giao dịch chỉ chạy một lần: nếu buyer seed đã có RFQ hoặc chứng từ bán hàng thì bỏ qua. Bước này cần sẵn một tài khoản admin để làm người tạo chính sách phí.

## Chạy lại

```powershell
# 1. (Chỉ khi sửa danh sách) tải ảnh sản phẩm, ghi imagePath + SHA-256 vào JSON
python scripts/fetch-marketplace-seed-media.py

# 2. Seed tài khoản, logo, giá, cấp demo, rồi lịch sử giao dịch.
#    Chỉ chạy ở Development, không khởi động web server.
$env:MarketplaceSeed__Password = '<mật khẩu dev, tối thiểu 10 ký tự>'
dotnet run --project VYGO_BE/VYGO_BE --launch-profile http -- --seed-marketplace
```

- Dữ liệu nằm ở `VYGO_BE/VYGO_BE/Data/marketplace-seed/marketplace-seed.json`.
  - Ảnh sản phẩm ở `media/`: 85 JPEG, khoảng 5,8 MB.
  - Logo ở `logos/`: 19 JPEG.
- Mỗi bước nằm trong một transaction riêng. Nếu lỗi thì ảnh mới ghi bị xóa.
- Chạy lại không tạo trùng. Lần chạy thứ hai sau khi seed xong không thêm gì: vẫn 1.280 đơn và 44 hồ sơ xác minh.
- Tài khoản đã có được giữ nguyên. Seeder chỉ điền phần còn trống: mật khẩu, logo, giá, cấp demo.
- Nếu trùng tên hoặc MST với một hồ sơ seller ở tài khoản khác, lệnh bỏ qua doanh nghiệp đó và ghi cảnh báo, không ghép tài khoản.
- Lệnh kiểm tra từng seller có ít nhất 5 sản phẩm, logo và ảnh khớp SHA-256, giá dương có `priceBasis`, đơn vị hợp lệ và nguồn HTTPS.

## Kiểm thử tải

```powershell
node scripts/marketplace-load-test.mjs --base http://127.0.0.1:5278 --password '<mật khẩu seed>' --duration 60
```

Mỗi người dùng ảo đăng nhập bằng một tài khoản seed (tối đa 41), rồi liên tục:
- tìm sản phẩm và nhà cung cấp;
- mở chi tiết, tải ảnh;
- mở workspace, onboarding và hội thoại.

Sau khi đăng nhập, script chỉ gửi GET, không ghi dữ liệu. `/api/v1/auth/*` bị giới hạn 100 request/phút/IP theo thiết kế, nên chỉ dùng để đăng nhập. Script tự chờ khi gặp 429.

Kết quả local đo trước khi thêm lịch sử giao dịch (API Development, SQL Server local, 41 người dùng ảo, 20 giây): khoảng 133 request/giây, 0 lỗi.

| Endpoint | p50 | p95 |
| --- | --- | --- |
| GET /products?q= | 597 ms | 1666 ms |
| GET /suppliers?q= | 807 ms | 1543 ms |
| GET /products/{id} | 181 ms | 645 ms |
| GET /products/{id}/image | 38 ms | 293 ms |
| GET /onboarding, /workspaces, /conversations | 28–68 ms | 179–368 ms |

Hai endpoint tìm kiếm danh sách chậm nhất. Nên xem chúng trước nếu cần tối ưu.

## Kiểm tra

- Backend build thành công, 0 cảnh báo. CSharpier đã format các file C# đã sửa.
- SQL:
  - 23/23 seller có logo, cấp L1–L3.
  - 142/143 sản phẩm có giá và ảnh; sản phẩm còn lại là của Lộc Trời.
  - 0 báo giá hoặc đơn hàng có tổng tiền lệch tổng các dòng.
  - 0 đơn hoàn tất có số đã thanh toán lệch tổng tiền đơn.
- API chạy ở cổng riêng, đăng nhập buyer Bách Hóa Xanh và seller Vĩnh Hoàn, đều trả HTTP 200 cho:
  - `/sales/documents` và `/sales/documents/register`;
  - chi tiết, lịch sử và luồng chứng từ của một đơn Closed;
  - `/sales/buyer-order-activity` và `/sales/seller-order-activity` (số đơn theo tháng);
  - `/rfqs`;
  - `/marketplace/commission-policies` và `/marketplace/commission-payments/orders` (công nợ phí sàn).
- API công khai: `/suppliers` trả avatar và cấp xác minh, `/products` trả giá và ảnh.
- Chưa kiểm tra qua API các endpoint admin (`/admin/marketplace/revenue`, `/admin/marketplace/orders`) vì không có mật khẩu admin trong phiên này. Đã kiểm tra số liệu tương ứng bằng SQL.
