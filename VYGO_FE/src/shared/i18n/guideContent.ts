import type { OverviewIconName } from '../components/icons/OverviewIcon'

export type GuideChapter = {
  title: string
  location: string
  intro: string
  actions: string[]
  tip: string
  href: string
  link: string
  icon: OverviewIconName
}

type GuideCopy = {
  seller: string; buyer: string; faq: string
  sellerSteps: GuideChapter[]; buyerSteps: GuideChapter[]
  questions: [string, string][]
  account: string; suppliers: string
}

export const guideContent: Record<'vi' | 'en', GuideCopy> = {
  vi: {
    seller: 'Dành cho người bán', buyer: 'Dành cho người mua', faq: 'Câu hỏi thường gặp',
    sellerSteps: [
      {
        title: 'Tạo tài khoản người bán', location: 'Trang chủ → Tạo tài khoản', icon: 'briefcase',
        intro: 'Dành cho doanh nghiệp, hợp tác xã hoặc hộ sản xuất muốn giới thiệu nguồn hàng và nhận yêu cầu mua hàng.',
        actions: [
          'Bấm Tạo tài khoản trên thanh đầu trang và chọn vai trò Người bán.',
          'Nhập tên người dùng, tên doanh nghiệp và email bạn đang sử dụng. Đặt mật khẩu từ 10 đến 128 ký tự, rồi nhập lại mật khẩu để xác nhận.',
          'Gửi biểu mẫu đăng ký. Nếu có thông báo lỗi dưới ô nhập, sửa thông tin được chỉ ra rồi gửi lại. Nếu email đã được dùng, chuyển sang Đăng nhập.',
          'Hoàn thành các bước thiết lập: giới thiệu đơn vị, sản phẩm chính, giấy tờ và kiểm tra thông tin. Xác nhận tính chính xác trước khi hoàn tất.',
        ],
        tip: 'Chuẩn bị sẵn thông tin liên hệ, địa chỉ, mã số thuế nếu áp dụng và ảnh giấy tờ rõ nét. Hoàn tất thiết lập chưa tự công khai gian hàng.',
        href: '/register?role=Seller', link: 'Mở trang đăng ký',
      },
      {
        title: 'Làm quen khu vực người bán', location: 'Khu vực của tôi → Tổng quan', icon: 'grid',
        intro: 'Sau khi đăng nhập và hoàn tất thiết lập, đây là nơi bạn quản lý hoạt động bán hàng.',
        actions: [
          'Mở Khu vực của tôi. Trên màn hình hẹp, bấm biểu tượng mầm cây để mở menu chức năng.',
          'Vào Gian hàng để sửa hồ sơ công khai; vào Sản phẩm để quản lý từng mặt hàng; vào Xác minh để xem kết quả thẩm định.',
          'Vào Bán hàng (RFQ) để đọc nhu cầu của khách. RFQ là yêu cầu báo giá: người mua mô tả hàng cần mua để bạn đề xuất giá và điều kiện.',
          'Dùng Đơn hàng & báo giá để quản lý chứng từ giao dịch; dùng Trao đổi để nhắn tin. Khi thao tác trên bảng, chọn một dòng trước khi bấm Xem hoặc Sửa.',
        ],
        tip: 'Nút bị mờ thường cần bạn chọn một dòng hoặc chờ trạng thái phù hợp. Khi lưu, luôn kiểm tra thông báo thành công trước khi rời trang.',
        href: '/seller', link: 'Mở khu vực người bán',
      },
      {
        title: 'Gửi giấy tờ để xác minh', location: 'Khu vực người bán → Xác minh', icon: 'shield',
        intro: 'Giấy tờ giúp người mua hiểu danh tính đơn vị và phạm vi chứng nhận đã được kiểm tra.',
        actions: [
          'Mở Xác minh, chọn Cập nhật giấy tờ để bổ sung hoặc chỉnh sửa hồ sơ.',
          'Nhập thông tin đúng theo giấy tờ pháp lý. Tải tệp gốc rõ chữ, đủ các phần cần đối chiếu; kiểm tra số giấy tờ, tên đơn vị và ngày hiệu lực.',
          'Bổ sung chứng nhận chuyên ngành nếu có. Kiểm tra từng mục và các lỗi được hiển thị, rồi gửi hồ sơ xét duyệt theo biểu mẫu.',
          'Quay lại Xác minh để xem trạng thái và nhận xét. Nếu hồ sơ cần bổ sung, sửa theo yêu cầu rồi gửi lại; tải tệp lên chưa đồng nghĩa được duyệt.',
        ],
        tip: 'L0 là thông tin tự khai; L1 là pháp lý đã xác minh; L2 là chứng nhận đã xác minh. L1 và L2 đều cần Admin thẩm định.',
        href: '/seller/verification', link: 'Mở hồ sơ xác minh',
      },
      {
        title: 'Hoàn thiện và công khai gian hàng', location: 'Khu vực người bán → Gian hàng', icon: 'sprout',
        intro: 'Gian hàng là hồ sơ giới thiệu đơn vị mà người mua xem trước khi kết nối với bạn.',
        actions: [
          'Mở Gian hàng và kiểm tra tên hiển thị, địa phương, phần giới thiệu, nhóm nông sản và thị trường hướng đến.',
          'Bổ sung ảnh đại diện, ảnh bìa và các nội dung phù hợp về năng lực, kinh nghiệm, điều kiện đặt hàng và liên hệ.',
          'Kiểm tra mô tả, ảnh và thông tin liên hệ. Chỉ khai năng lực, chứng nhận và thị trường đúng với thực tế của đơn vị.',
          'Chọn tùy chọn công khai hồ sơ khi đã sẵn sàng, rồi lưu. Kiểm tra thông báo lưu và xem lại gian hàng trên danh sách Nhà cung cấp.',
        ],
        tip: 'Muốn tiếp tục chuẩn bị riêng, để hồ sơ ở trạng thái chưa công khai. Sản phẩm chỉ hiển thị với người mua khi gian hàng cũng đã công khai.',
        href: '/seller/profile', link: 'Chỉnh sửa gian hàng',
      },
      {
        title: 'Thêm sản phẩm đầu tiên', location: 'Khu vực người bán → Sản phẩm', icon: 'box',
        intro: 'Mỗi sản phẩm cần mô tả đủ rõ để người mua đánh giá và gửi yêu cầu sát với khả năng cung ứng.',
        actions: [
          'Vào Sản phẩm, bấm Mới. Nhập tên dễ hiểu và chọn đúng nhóm nông sản.',
          'Bổ sung ảnh, mô tả, quy cách, đơn vị, lượng đặt tối thiểu và năng lực mỗi tháng. Nếu điền giá tham khảo, kiểm tra đúng tiền tệ và đơn vị tính.',
          'Lưu sản phẩm rồi kiểm tra lại dòng vừa tạo. Bản nháp dùng để chuẩn bị nội dung và chưa xuất hiện công khai.',
          'Chọn dòng sản phẩm, bấm Công khai khi thông tin đã đủ. Dùng Xem để kiểm tra trang sản phẩm; chọn Sửa khi cần cập nhật hoặc ẩn khi ngừng giới thiệu.',
        ],
        tip: 'Nếu chưa công khai được, kiểm tra gian hàng trước. Giá tham khảo giúp khách hình dung mức giá; báo giá giao dịch còn phụ thuộc số lượng và điều kiện cụ thể.',
        href: '/seller/products', link: 'Mở quản lý sản phẩm',
      },
      {
        title: 'Đọc và phản hồi yêu cầu mua hàng', location: 'Khu vực người bán → Bán hàng (RFQ)', icon: 'request',
        intro: 'Đọc kỹ yêu cầu của người mua trước khi lập báo giá để giảm việc hỏi lại hoặc điều chỉnh.',
        actions: [
          'Mở Bán hàng (RFQ). Tìm theo số phiếu, đối tác hoặc tiêu đề; dùng bộ lọc trạng thái và thời gian khi danh sách có nhiều phiếu.',
          'Chọn yêu cầu và bấm Xem. Đọc từng dòng hàng, số lượng, quy cách, nơi nhận, ngày cần hàng và hạn phản hồi.',
          'Kiểm tra điều kiện thanh toán, giao hàng, yêu cầu chất lượng và tệp đính kèm. Bấm Trao đổi nếu còn điểm cần làm rõ với người mua.',
          'Khi yêu cầu còn cho phép phản hồi và bạn có thể đáp ứng, chọn Lập báo giá. Dữ liệu từ RFQ giúp bạn chuẩn bị báo giá cho đúng nhu cầu.',
        ],
        tip: 'Ghi lại số phiếu khi trao đổi để hai bên nói về cùng một nhu cầu. RFQ là đề nghị mua hàng, chưa phải đơn hàng đã chốt.',
        href: '/seller/requests', link: 'Xem yêu cầu báo giá',
      },
      {
        title: 'Theo dõi báo giá và đơn hàng', location: 'Khu vực người bán → Đơn hàng & báo giá', icon: 'document',
        intro: 'Quản lý báo giá và các bước thực hiện đơn hàng theo trạng thái của từng chứng từ.',
        actions: [
          'Mở báo giá được lập từ RFQ. Kiểm tra hàng hóa, số lượng, đơn giá, tiền tệ, hiệu lực và các điều kiện giao dịch trước khi gửi hoặc phát hành.',
          'Theo dõi phản hồi của người mua. Khi cần sửa, dùng thao tác điều chỉnh mà chứng từ cho phép và kiểm tra lại nội dung trước khi gửi.',
          'Mở đơn hàng liên quan để xem nội dung hai bên đã thống nhất. Kiểm tra trạng thái và các thao tác đang được phép thực hiện.',
          'Ghi nhận giao hàng, tiền cọc hoặc thanh toán bằng các thao tác tương ứng khi phát sinh thực tế. Theo dõi tiến độ và đối chiếu chứng từ trước khi xác nhận hoàn tất.',
        ],
        tip: 'Chọn đúng chứng từ trước khi thao tác. Những nút được hiển thị phụ thuộc vai trò và trạng thái; không xác nhận đã nhận tiền khi chưa đối chiếu thực tế.',
        href: '/seller/sales', link: 'Mở đơn hàng và báo giá',
      },
      {
        title: 'Trao đổi và kiểm tra tài khoản', location: 'Khu vực người bán → Trao đổi / Tài khoản', icon: 'chat',
        intro: 'Duy trì liên hệ với người mua và kiểm tra quyền lợi tài khoản trong quá trình sử dụng.',
        actions: [
          'Mở Trao đổi và chọn đúng cuộc hội thoại. Nêu rõ tên hàng hoặc số RFQ, báo giá, đơn hàng khi đặt câu hỏi.',
          'Khi hai bên thống nhất thay đổi giá, số lượng hoặc điều kiện, cập nhật chứng từ bằng thao tác được phép; nội dung chat chưa tự sửa đơn hàng.',
          'Mở Tài khoản để kiểm tra thông tin đăng nhập, doanh nghiệp và gói đang sử dụng. Vào Gói tài khoản nếu cần so sánh quyền lợi.',
          'Khi cần đối chiếu khoản hoa hồng, mở Hoa hồng & đối soát. Nếu dữ liệu tải lỗi, dùng Tải lại hoặc Thử lại; đọc thông báo trước khi gửi lại thao tác.',
        ],
        tip: 'Bạn có thể quay về hướng dẫn bất cứ lúc nào. Dùng Về mục lục để chọn chương hoặc nút ở mép sách để lật. Chọn Toàn màn hình khi muốn mở rộng vùng đọc.',
        href: '/seller/messages', link: 'Mở trao đổi',
      },
    ],
    buyerSteps: [
      {
        title: 'Tạo tài khoản người mua', location: 'Trang chủ → Tạo tài khoản', icon: 'briefcase',
        intro: 'Dành cho người phụ trách mua hàng muốn tìm nguồn cung, gửi yêu cầu và theo dõi giao dịch.',
        actions: [
          'Bấm Tạo tài khoản trên đầu trang và chọn Người mua.',
          'Điền tên người dùng, tên doanh nghiệp và email liên hệ. Đặt mật khẩu từ 10 đến 128 ký tự và nhập lại chính xác, rồi gửi đăng ký.',
          'Hoàn thành thiết lập doanh nghiệp: quốc gia, người liên hệ và email nhận phản hồi. Nhập thông tin đúng để nhà cung cấp liên hệ được.',
          'Khai nhu cầu hàng hóa và tiêu chí nhà cung cấp, kiểm tra lại rồi hoàn tất. Khi quay lại web, dùng Đăng nhập với email và mật khẩu đã đăng ký.',
        ],
        tip: 'Có lỗi dưới ô nhập thì sửa theo thông báo. Nếu đã có tài khoản với email này, chuyển sang Đăng nhập thay vì đăng ký thêm.',
        href: '/register?role=Buyer', link: 'Mở trang đăng ký',
      },
      {
        title: 'Làm quen khu vực người mua', location: 'Khu vực của tôi → Tổng quan', icon: 'grid',
        intro: 'Khu vực người mua tập hợp hồ sơ doanh nghiệp, nhu cầu tìm hàng và các giao dịch của bạn.',
        actions: [
          'Mở Khu vực của tôi sau khi đăng nhập. Nếu menu đang thu gọn, bấm biểu tượng mầm cây để mở các mục chức năng.',
          'Vào Công ty để xem hồ sơ, người liên hệ và thông tin giao nhận. Chọn Chỉnh sửa thông tin khi cần cập nhật.',
          'Nhu cầu lưu tiêu chí mua hàng; Nguồn cung giúp tìm đơn vị phù hợp. Mua hàng (RFQ) lưu các yêu cầu báo giá bạn gửi.',
          'Báo giá & đơn hàng dùng để theo dõi giao dịch; Trao đổi dùng để nhắn tin. Trong bảng danh sách, chọn một dòng rồi bấm Xem để đọc chi tiết.',
        ],
        tip: 'RFQ là viết tắt của yêu cầu báo giá: bạn mô tả hàng cần mua, nhà cung cấp phản hồi bằng giá và điều kiện đề xuất.',
        href: '/buyer', link: 'Mở khu vực người mua',
      },
      {
        title: 'Khai nhu cầu tìm nguồn hàng', location: 'Khu vực người mua → Nhu cầu', icon: 'request',
        intro: 'Nhu cầu càng rõ, bạn càng dễ tìm nhà cung cấp phù hợp và nhận phản hồi đúng trọng tâm.',
        actions: [
          'Mở Nhu cầu, chọn Chỉnh sửa nhu cầu để cập nhật hồ sơ tìm nguồn hàng.',
          'Chọn ngành hàng; nhập quy cách, khối lượng, đơn vị và tần suất mua. Ví dụ: xoài tươi, 2 tấn mỗi tháng, quy cách đóng thùng.',
          'Bổ sung điểm đến, lịch nhận hàng, đóng gói và ngân sách nếu đã có. Chọn cấp xác minh tối thiểu, chứng nhận hoặc yêu cầu truy xuất phù hợp.',
          'Kiểm tra các bước thiết lập và hoàn tất lưu. Mở Nguồn cung để xem các nhà cung cấp được đối chiếu với nhu cầu đã khai.',
        ],
        tip: 'Tiêu chí xác minh là yêu cầu bạn đặt cho người bán, không phải cấp xác minh của người mua. Chưa có kết quả thì thử nới tiêu chí hoặc xem toàn bộ Nhà cung cấp.',
        href: '/buyer/needs', link: 'Xem nhu cầu của bạn',
      },
      {
        title: 'Tìm và xem nhà cung cấp', location: 'Thanh đầu trang → Nhà cung cấp', icon: 'search',
        intro: 'Tìm đơn vị cung ứng, đọc hồ sơ và xem sản phẩm trước khi gửi yêu cầu.',
        actions: [
          'Mở Nhà cung cấp, nhập tên cần tìm hoặc lọc theo nhóm hàng, địa phương, thị trường và cấp xác minh.',
          'Mở hồ sơ của đơn vị quan tâm. Đọc Giới thiệu, Nông sản, Năng lực và Kinh nghiệm để đối chiếu khả năng đáp ứng.',
          'Trong Xác minh, xem phạm vi đã kiểm tra và thông tin chứng nhận. Mở sản phẩm để đọc quy cách, lượng đặt tối thiểu và giá tham khảo nếu có.',
          'Dùng Trao đổi để hỏi thêm hoặc Yêu cầu báo giá để bắt đầu RFQ. Bạn cũng có thể vào Nguồn cung trong khu vực người mua để xem gợi ý theo nhu cầu.',
        ],
        tip: 'Giá hiển thị là giá tham khảo; hãy yêu cầu báo giá theo số lượng, nơi giao và điều kiện của bạn. Không có kết quả tìm kiếm thì bỏ bớt bộ lọc.',
        href: '/suppliers', link: 'Khám phá nhà cung cấp',
      },
      {
        title: 'Gửi yêu cầu báo giá (RFQ)', location: 'Hồ sơ nhà cung cấp → Yêu cầu báo giá', icon: 'handshake',
        intro: 'Một RFQ đầy đủ giúp nhà cung cấp tính giá và chuẩn bị điều kiện giao dịch sát với nhu cầu.',
        actions: [
          'Bấm Yêu cầu báo giá trên hồ sơ nhà cung cấp; hoặc vào Mua hàng (RFQ), bấm Mới và chọn nhà cung cấp trong biểu mẫu.',
          'Điền tiêu đề, từng dòng hàng, quy cách, số lượng và đơn vị. Kiểm tra tiền tệ, nơi nhận, thời gian cần hàng và hạn phản hồi.',
          'Bổ sung yêu cầu đóng gói, thanh toán, chất lượng hoặc kiểm nghiệm. Đính kèm tài liệu nếu cần: PDF, PNG hoặc JPEG, tối đa 5 MB mỗi tệp và 10 tệp.',
          'Đọc lại toàn bộ, đánh dấu xác nhận đã kiểm tra rồi bấm Gửi yêu cầu. Vào Mua hàng (RFQ) để xem số phiếu, trạng thái và phản hồi.',
        ],
        tip: 'Đừng ghi nhu cầu quá chung như “cần mua trái cây”. Nêu rõ loại hàng, lượng mua, quy cách và nơi nhận để nhà cung cấp có đủ dữ liệu báo giá.',
        href: '/buyer/requests', link: 'Mở danh sách RFQ',
      },
      {
        title: 'Xem và kiểm tra báo giá', location: 'Khu vực người mua → Báo giá & đơn hàng', icon: 'document',
        intro: 'Đối chiếu báo giá với yêu cầu đã gửi trước khi chuyển sang đặt hàng.',
        actions: [
          'Mở RFQ và dùng Xem báo giá khi đã có phản hồi; hoặc vào Báo giá & đơn hàng để tìm chứng từ liên quan.',
          'Kiểm tra tên hàng, quy cách, số lượng, đơn vị tính, đơn giá, tiền tệ, tổng tiền và hiệu lực báo giá.',
          'Đọc kỹ điều kiện thanh toán, đóng gói, địa điểm và phương thức giao hàng. Dùng Trao đổi để làm rõ điểm khác với nhu cầu ban đầu.',
          'Khi báo giá phù hợp và còn cho phép, dùng Đặt hàng từ báo giá. Đọc lại nội dung đơn hàng và hoàn thành bước xác nhận mà hệ thống yêu cầu.',
        ],
        tip: 'Gửi RFQ chưa tạo đơn hàng. Báo giá có thời hạn riêng; nếu nội dung hoặc thời hạn không còn phù hợp, trao đổi để có báo giá cập nhật.',
        href: '/buyer/sales', link: 'Mở báo giá và đơn hàng',
      },
      {
        title: 'Theo dõi giao hàng và thanh toán', location: 'Khu vực người mua → Báo giá & đơn hàng', icon: 'box',
        intro: 'Mở đúng đơn hàng để theo dõi tiến độ và đối chiếu những gì hai bên đã thực hiện.',
        actions: [
          'Chọn đơn hàng cần theo dõi và mở chi tiết. Kiểm tra đối tác, hàng hóa, số lượng, điều kiện và trạng thái hiện tại.',
          'Xem thông tin giao hàng và các chứng từ liên quan khi được cập nhật. Đối chiếu với hàng thực nhận trước khi xác nhận các bước tương ứng.',
          'Ghi nhận hoặc kiểm tra thanh toán theo thao tác đơn hàng cho phép. Bổ sung thông tin và bằng chứng đúng với giao dịch thực tế.',
          'Nếu có sai lệch, mở Trao đổi với người bán, nêu số đơn và nội dung cần xử lý. Theo dõi cập nhật trên chứng từ cho đến khi đủ điều kiện hoàn tất.',
        ],
        tip: 'Ghi nhận thanh toán trên web là cập nhật chứng từ; không có nghĩa tiền tự được chuyển. Chỉ xác nhận trạng thái khi bạn đã kiểm tra thực tế.',
        href: '/buyer/sales', link: 'Theo dõi đơn hàng',
      },
      {
        title: 'Trao đổi và dùng web hằng ngày', location: 'Khu vực người mua → Trao đổi / Tài khoản', icon: 'chat',
        intro: 'Theo dõi phản hồi, giữ hồ sơ chính xác và sử dụng các thao tác cơ bản khi quay lại web.',
        actions: [
          'Vào Trao đổi và chọn đúng nhà cung cấp. Viết rõ câu hỏi, tên sản phẩm và số RFQ hoặc đơn hàng để dễ tra cứu.',
          'Cập nhật Công ty khi đổi người liên hệ; cập nhật Nhu cầu khi thay đổi kế hoạch mua. Kiểm tra thông báo lưu thành công sau mỗi lần sửa.',
          'Vào Tài khoản để xem thông tin và gói đang sử dụng. Dùng VI / EN ở đầu trang để đổi ngôn ngữ hiển thị.',
          'Khi dữ liệu tải lỗi, chọn Thử lại hoặc Tải lại. Nếu không tìm thấy phiếu, kiểm tra bộ lọc và khoảng ngày; nếu nút Xem bị mờ, chọn một dòng trước.',
        ],
        tip: 'Trong sách này, bấm mũi tên hoặc vuốt ngang để lật; dùng Về mục lục để tìm chương và Toàn màn hình để mở rộng vùng đọc.',
        href: '/buyer/messages', link: 'Mở trao đổi',
      },
    ],
    questions: [
      ['Tôi nên chọn Người bán hay Người mua?', 'Chọn Người bán nếu bạn giới thiệu sản phẩm và nhận nhu cầu mua hàng. Chọn Người mua nếu bạn tìm nhà cung cấp và gửi yêu cầu báo giá. Hãy chọn đúng vai trò ngay tại trang đăng ký.'],
      ['Tôi đã lưu nhưng sản phẩm chưa xuất hiện?', 'Kiểm tra gian hàng đã công khai chưa, rồi kiểm tra trạng thái từng sản phẩm. Sản phẩm ở bản nháp hoặc thuộc gian hàng chưa công khai sẽ chưa hiển thị với người mua.'],
      ['RFQ, báo giá và đơn hàng khác nhau thế nào?', 'RFQ là nhu cầu do người mua gửi. Báo giá là đề xuất giá và điều kiện của người bán. Đơn hàng ghi nhận nội dung đặt mua theo quy trình xác nhận trên hệ thống. Gửi RFQ chưa đồng nghĩa đã đặt hàng.'],
      ['Cấp xác minh và gói tài khoản có giống nhau không?', 'Không. L0 là thông tin tự khai; L1 và L2 dựa trên hồ sơ được Admin thẩm định. Gói tài khoản quy định quyền lợi sử dụng và không tự nâng cấp xác minh.'],
      ['Vì sao nút Xem, Sửa hoặc Lập báo giá bị mờ?', 'Trước tiên hãy chọn một dòng trong danh sách. Một số thao tác còn phụ thuộc vai trò, trạng thái chứng từ và hạn phản hồi. Mở chi tiết để kiểm tra thông tin trước khi tiếp tục.'],
      ['Tôi sửa nhu cầu hoặc thông tin công ty ở đâu?', 'Người mua vào Công ty → Chỉnh sửa thông tin hoặc Nhu cầu → Chỉnh sửa nhu cầu. Người bán sửa nội dung công khai trong Gian hàng, sản phẩm trong Sản phẩm và giấy tờ trong Xác minh → Cập nhật giấy tờ.'],
      ['Tìm kiếm không có kết quả thì làm gì?', 'Thử bỏ bớt bộ lọc, xóa từ khóa hoặc mở rộng khoảng ngày. Với Nguồn cung, kiểm tra lại ngành hàng và cấp xác minh yêu cầu. Khi có lỗi kết nối, dùng Thử lại hoặc Tải lại.'],
      ['Nhắn tin có tự thay đổi báo giá hay đơn hàng không?', 'Không. Sau khi thống nhất qua Trao đổi, hai bên cần cập nhật và xác nhận chứng từ bằng những thao tác hệ thống cho phép. Hãy đối chiếu nội dung trên chứng từ trước khi thực hiện giao dịch.'],
    ],
    account: 'Vào khu vực của tôi', suppliers: 'Khám phá nhà cung cấp',
  },
  en: {
    seller: 'For sellers', buyer: 'For buyers', faq: 'Frequently asked questions',
    sellerSteps: [
      {
        title: 'Create a seller account', location: 'Home → Create account', icon: 'briefcase',
        intro: 'For companies, cooperatives and producers introducing their products and receiving sourcing requests.',
        actions: ['Select Create account in the header and choose Seller.', 'Enter your name, company and a working email. Create a password of 10–128 characters and enter it again to confirm.', 'Submit the form. Correct any highlighted fields; if the email is already registered, use Sign in.', 'Complete business details, your main product, documents and the final review. Confirm accuracy before finishing.'],
        tip: 'Have your contact details, address, tax ID where applicable and readable document images ready. Completing setup does not publish your storefront.',
        href: '/register?role=Seller', link: 'Open registration',
      },
      {
        title: 'Explore your seller workspace', location: 'My workspace → Overview', icon: 'grid',
        intro: 'After signing in and completing setup, manage your selling activity from this workspace.',
        actions: ['Open My workspace. On a narrow screen, select the sprout icon to expand the navigation.', 'Use Storefront for your public profile, Products for individual listings and Verification for review results.', 'Open Sales (RFQ) to read buyer requirements. An RFQ is a request for quotation: the buyer describes a need so you can propose prices and terms.', 'Use Orders & quotes for transaction documents and Messages for conversations. Select a table row before choosing View or Edit.'],
        tip: 'A disabled action may require a selected row or an eligible document status. Check the save confirmation before leaving a form.',
        href: '/seller', link: 'Open seller workspace',
      },
      {
        title: 'Submit verification documents', location: 'Seller workspace → Verification', icon: 'shield',
        intro: 'Documents help buyers understand your business identity and the scope of reviewed certificates.',
        actions: ['Open Verification and select Update documents.', 'Match business details to legal records. Upload readable originals and check document numbers, company names and validity dates.', 'Add relevant industry certificates. Review all entries and displayed errors, then submit the documents for review.', 'Return to Verification to check status and comments. If changes are requested, correct the information and resubmit; uploading does not mean approval.'],
        tip: 'L0 is self-declared information, L1 is verified legal documentation and L2 is verified certification. L1 and L2 both require Admin review.',
        href: '/seller/verification', link: 'Open verification',
      },
      {
        title: 'Complete and publish your storefront', location: 'Seller workspace → Storefront', icon: 'sprout',
        intro: 'Your storefront introduces your business to buyers before they contact you.',
        actions: ['Open Storefront and review the display name, location, introduction, product categories and target markets.', 'Add a profile image, cover and relevant details about capacity, experience, ordering terms and contacts.', 'Review images, descriptions and contact details. Declare only the capabilities, certificates and markets that apply to your business.', 'Enable profile publication when ready and save. Check the save confirmation and review your listing in Suppliers.'],
        tip: 'Leave the profile unpublished while preparing it. Products can appear publicly only when the storefront is also published.',
        href: '/seller/profile', link: 'Edit storefront',
      },
      {
        title: 'Add your first product', location: 'Seller workspace → Products', icon: 'box',
        intro: 'A clear product listing helps buyers assess suitability and send relevant requests.',
        actions: ['Open Products, select New, enter a clear name and choose the correct category.', 'Add images, description, specifications, unit, minimum order quantity and monthly capacity. Check the currency and unit if entering a reference price.', 'Save and review the new row. A draft is for preparing content and is not publicly listed.', 'Select the product row and choose Publish when ready. Use View to review the listing, Edit to update it or hide it when you stop offering it.'],
        tip: 'If publication is unavailable, check your storefront first. Reference prices are indicative; transaction quotes depend on quantities and specific terms.',
        href: '/seller/products', link: 'Manage products',
      },
      {
        title: 'Read and respond to buyer requests', location: 'Seller workspace → Sales (RFQ)', icon: 'request',
        intro: 'Read the full request before quoting to reduce follow-up questions and revisions.',
        actions: ['Open Sales (RFQ). Search by number, counterparty or subject; filter by status and date when needed.', 'Select a request and choose View. Check each item, quantity, specifications, destination, required date and response deadline.', 'Read payment, delivery and quality requirements and any attachments. Use Chat to clarify missing information.', 'When the request permits a response and you can supply the goods, choose Create quotation to prepare a quote from the RFQ.'],
        tip: 'Mention the request number in conversations. An RFQ describes a purchasing need and is not a confirmed order.',
        href: '/seller/requests', link: 'View quotation requests',
      },
      {
        title: 'Track quotes and orders', location: 'Seller workspace → Orders & quotes', icon: 'document',
        intro: 'Manage quotations and order fulfilment according to each document’s current status.',
        actions: ['Open the quotation created from an RFQ. Check goods, quantities, prices, currency, validity and terms before sending or issuing it.', 'Monitor the buyer’s response. Use the available revision action when changes are needed and review the revised content before sending.', 'Open the related order to review the agreed details, current status and actions you are allowed to take.', 'Record deliveries, deposits or payments when they occur using the relevant actions. Reconcile documents and progress before confirming completion.'],
        tip: 'Select the correct document first. Available actions depend on your role and document status; confirm receipt of funds only after checking the actual payment.',
        href: '/seller/sales', link: 'Open orders and quotes',
      },
      {
        title: 'Messages and account information', location: 'Seller workspace → Messages / Account', icon: 'chat',
        intro: 'Stay in contact with buyers and check your account benefits as you use VYGO.',
        actions: ['Open Messages and select the right conversation. Include the product name or RFQ, quotation or order number in your question.', 'If prices, quantities or terms change, update the transaction document through the permitted actions. Chat messages do not automatically amend an order.', 'Open Account to check login details, company information and your current membership. Open Membership plans to compare benefits.', 'Use Commission & statements to review commission records. If loading fails, use Reload or Retry and read the feedback before repeating an action.'],
        tip: 'Return to this guide anytime. Use Back to contents to choose a chapter, the edge arrows to turn pages and Full screen to expand the reading area.',
        href: '/seller/messages', link: 'Open messages',
      },
    ],
    buyerSteps: [
      {
        title: 'Create a buyer account', location: 'Home → Create account', icon: 'briefcase',
        intro: 'For purchasing contacts who want to find suppliers, request quotations and track transactions.',
        actions: ['Select Create account in the header and choose Buyer.', 'Enter your name, company and contact email. Create a password of 10–128 characters, confirm it and submit the registration.', 'Complete your company setup, including country, purchasing contact and email. Use accurate details so suppliers can reach you.', 'Describe your sourcing needs and supplier criteria, review the information and finish setup. Use your registered email and password to sign in next time.'],
        tip: 'Correct highlighted fields according to the feedback. If the email already has an account, use Sign in instead of registering again.',
        href: '/register?role=Buyer', link: 'Open registration',
      },
      {
        title: 'Explore your buyer workspace', location: 'My workspace → Overview', icon: 'grid',
        intro: 'Your workspace brings together your company information, sourcing needs and transactions.',
        actions: ['Open My workspace after signing in. Select the sprout icon if navigation is collapsed.', 'Use Company to review business, contact and delivery details. Select Edit information when updates are needed.', 'Sourcing stores your requirements; Matches finds relevant suppliers. Purchasing (RFQ) lists the quotation requests you send.', 'Use Quotes & orders to track transactions and Messages for conversations. Select a table row and choose View to read its details.'],
        tip: 'RFQ means request for quotation: you describe the goods you need and a supplier responds with proposed prices and terms.',
        href: '/buyer', link: 'Open buyer workspace',
      },
      {
        title: 'Describe your sourcing needs', location: 'Buyer workspace → Sourcing', icon: 'request',
        intro: 'Clear requirements make it easier to find suitable suppliers and receive relevant responses.',
        actions: ['Open Sourcing and choose Edit sourcing needs.', 'Select a category and enter specifications, volume, unit and purchasing frequency. For example: fresh mangoes, two tonnes monthly, packed in cartons.', 'Add destination, delivery schedule, packaging and budget if known. Select a minimum supplier verification level and relevant certificate or traceability requirements.', 'Review the setup steps and finish saving. Open Matches to see suppliers compared against your saved requirements.'],
        tip: 'Verification criteria describe requirements for sellers, not a buyer verification level. If no suppliers match, broaden the criteria or browse all Suppliers.',
        href: '/buyer/needs', link: 'View sourcing needs',
      },
      {
        title: 'Find and review suppliers', location: 'Header → Suppliers', icon: 'search',
        intro: 'Find suppliers, review their profiles and inspect products before sending a request.',
        actions: ['Open Suppliers, search by name or filter by category, location, target market and verification level.', 'Open a supplier profile and read About, Products, Capabilities and Experience to assess suitability.', 'Under Verification, review the checked scope and certificate information. Open products to inspect specifications, minimum quantities and any reference prices.', 'Use Message supplier to ask questions or Request a quote to start an RFQ. Matches in your buyer workspace offers suggestions based on your needs.'],
        tip: 'Displayed prices are indicative. Request a quotation for your quantities, destination and terms. Remove filters if your search returns no results.',
        href: '/suppliers', link: 'Explore suppliers',
      },
      {
        title: 'Send a quotation request (RFQ)', location: 'Supplier profile → Request a quote', icon: 'handshake',
        intro: 'A complete RFQ gives the supplier enough information to propose prices and transaction terms.',
        actions: ['Select Request a quote on a supplier profile; or open Purchasing (RFQ), select New and choose a supplier in the form.', 'Enter a subject, item lines, specifications, quantities and units. Check currency, destination, required date and response deadline.', 'Add packaging, payment, quality or testing requirements. Attach PDF, PNG or JPEG files if needed: up to 5 MB per file and 10 files.', 'Review the entire request, tick the review confirmation and select Send request. Return to Purchasing (RFQ) to check the number, status and response.'],
        tip: 'Avoid vague requests such as “need fruit”. Include the product type, volume, specifications and delivery destination so the supplier can quote accurately.',
        href: '/buyer/requests', link: 'Open RFQ list',
      },
      {
        title: 'Review a supplier quotation', location: 'Buyer workspace → Quotes & orders', icon: 'document',
        intro: 'Compare the quotation with your request before placing an order.',
        actions: ['Open the RFQ and choose View quotation when available, or find the related document in Quotes & orders.', 'Check product names, specifications, quantities, units, prices, currency, totals and quotation validity.', 'Read payment terms, packaging, delivery place and method. Use Messages to clarify anything that differs from your original needs.', 'When suitable and allowed, choose Place order from quote. Review the order details and complete the confirmation steps requested by the system.'],
        tip: 'Sending an RFQ does not create an order. Quotations have their own validity; ask for an updated quote if its content or expiry is no longer suitable.',
        href: '/buyer/sales', link: 'Open quotes and orders',
      },
      {
        title: 'Track delivery and payment', location: 'Buyer workspace → Quotes & orders', icon: 'box',
        intro: 'Open the correct order to track progress and reconcile what both parties have completed.',
        actions: ['Select and open the order. Check the counterparty, goods, quantities, agreed terms and current status.', 'Review delivery details and related documents as they are updated. Compare them with goods actually received before confirming the relevant steps.', 'Record or review payments using the available order actions. Enter information and supporting evidence that match the actual transaction.', 'For discrepancies, message the seller with the order number and issue. Follow document updates until the order is eligible for completion.'],
        tip: 'Recording a payment updates transaction records; it does not automatically transfer money. Confirm statuses only after checking the actual transaction.',
        href: '/buyer/sales', link: 'Track orders',
      },
      {
        title: 'Messages and everyday use', location: 'Buyer workspace → Messages / Account', icon: 'chat',
        intro: 'Follow responses, keep your profile accurate and use the basic tools when returning to VYGO.',
        actions: ['Open Messages and select the correct supplier. Include a clear question, product name and RFQ or order number.', 'Update Company when contacts change and Sourcing when purchasing plans change. Check the save confirmation after editing.', 'Open Account to review your information and current membership. Use VI / EN in the header to change the display language.', 'Use Retry or Reload if data fails to load. Check filters and date ranges for missing documents; select a row first if View is disabled.'],
        tip: 'In this book, use the arrows or swipe to turn pages. Back to contents opens the chapter list, and Full screen expands the reading area.',
        href: '/buyer/messages', link: 'Open messages',
      },
    ],
    questions: [
      ['Should I choose Seller or Buyer?', 'Choose Seller to list products and receive purchasing requests. Choose Buyer to find suppliers and request quotations. Select the appropriate role during registration.'],
      ['Why is my saved product not public?', 'Check that both the storefront and individual product are published. Draft products and products belonging to an unpublished storefront are not visible to buyers.'],
      ['How do RFQs, quotations and orders differ?', 'An RFQ describes a buyer’s requirements. A quotation proposes the seller’s prices and terms. An order records the purchase through the system’s confirmation process. Sending an RFQ does not place an order.'],
      ['Are verification levels and membership the same?', 'No. L0 is self-declared; L1 and L2 depend on Admin-reviewed evidence. Membership determines usage benefits and does not automatically raise verification levels.'],
      ['Why are View, Edit or Create quotation disabled?', 'Select a list row first. Some actions also depend on your role, document status and response deadline. Open the details to review the current information.'],
      ['Where can I edit company details or sourcing needs?', 'Buyers can use Company → Edit information or Sourcing → Edit sourcing needs. Sellers update public details in Storefront, listings in Products and documents in Verification → Update documents.'],
      ['What if a search returns no results?', 'Remove filters, clear keywords or broaden the date range. In Matches, check the selected category and required verification level. Use Retry or Reload for connection errors.'],
      ['Do messages automatically amend a quotation or order?', 'No. After agreeing in Messages, update and confirm the transaction document through permitted actions. Check the document before proceeding with the transaction.'],
    ],
    account: 'Open my workspace', suppliers: 'Explore suppliers',
  },
}
