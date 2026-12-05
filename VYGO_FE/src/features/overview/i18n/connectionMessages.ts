const vi = {
  eyebrow: 'HÀNH TRÌNH KẾT NỐI CÙNG VYGO',
  chooseProduct: 'Bạn đang tìm nguồn nông sản nào?',
  source: 'NGUỒN NÔNG SẢN VIỆT',
  sourceTitle: 'Nông sản Việt',
  sourceDetail: 'Kết nối vùng trồng và thị trường.',
  sourcePhotoDescription: 'Ảnh minh họa ruộng bậc thang xanh tại Việt Nam',
  photoLabel: 'Ảnh minh họa',
  productDetails: {
    coffee: 'Hạt cà phê & sản phẩm từ cà phê',
    rice: 'Lúa gạo & nguồn cung ngũ cốc',
    cashew: 'Hạt điều & sản phẩm từ điều',
    fruit: 'Trái cây & nông sản tươi',
  },
  photoDescriptions: {
    coffee: 'Ảnh cận cảnh hạt cà phê rang',
    rice: 'Ảnh cận cảnh những hạt gạo trắng',
    cashew: 'Hạt điều trong bát gốm đen',
    fruit: 'Những quả xoài chín trong giỏ đan',
  },
  hub: 'Kết nối bằng sự minh bạch',
  chooseMarket: 'Chọn thị trường bạn quan tâm',
  marketEyebrow: 'THỊ TRƯỜNG ĐANG CHỌN',
  marketIntro: 'Tìm nguồn cung phù hợp theo nhóm nông sản và thị trường của bạn.',
  productGroups: 'Khám phá theo nông sản',
  mapLabel: 'Nguồn cung Việt · Kết nối thế giới',
  mapHint: 'Chọn thị trường để xem kết nối từ Việt Nam.',
  oceans: { atlantic: 'ĐẠI TÂY DƯƠNG', indian: 'ẤN ĐỘ DƯƠNG', pacific: 'THÁI BÌNH DƯƠNG' },
  products: { coffee: 'Cà phê', rice: 'Gạo', cashew: 'Hạt điều', fruit: 'Trái cây' },
  markets: {
    VN: { name: 'Việt Nam', short: 'Việt Nam', description: 'Thị trường nội địa' },
    EU: { name: 'Liên minh châu Âu', short: 'Châu Âu', description: 'Thị trường quốc tế' },
    US: { name: 'Hoa Kỳ', short: 'Hoa Kỳ', description: 'Thị trường quốc tế' },
  },
  explore: 'Khám phá nhà cung cấp',
  hint: 'Chọn nông sản và thị trường để khám phá nguồn cung phù hợp.',
  processLink: 'Cách VYGO hoạt động',
  landscapeCaption: 'Từ vùng trồng Việt Nam, mở những kết nối mới.',
  guestHint: 'Khám phá nhà cung cấp không cần đăng nhập.',
  trustLink: 'Tìm hiểu cách xác minh nhà cung cấp',
  proofPoints: [
    { title: 'Hiểu rõ đối tác', description: 'Hồ sơ và năng lực cung ứng' },
    { title: 'Xem phạm vi xác minh', description: 'Khung L0–L3 và bằng chứng' },
    { title: 'Thống nhất trước giao dịch', description: 'Đề xuất, báo giá và tiến độ' },
  ],
  selected: 'Bộ lọc khám phá',
  illustration: 'Bản đồ minh họa kết nối từ Việt Nam đến các thị trường quốc tế.',
}
type ConnectionMessages = Omit<typeof vi, 'markets' | 'productDetails' | 'photoDescriptions'> & {
  markets: Record<keyof typeof vi.markets, { name: string; short: string; description: string }>
  productDetails: Record<keyof typeof vi.products, string>
  photoDescriptions: Record<keyof typeof vi.products, string>
}
const en: ConnectionMessages = {
  eyebrow: 'EXPLORE THE VYGO CONNECTION',
  chooseProduct: 'What are you looking to source?',
  source: 'GROWN IN VIETNAM',
  sourceTitle: 'Vietnamese agriculture',
  sourceDetail: 'Connecting growing regions and markets.',
  sourcePhotoDescription: 'Illustrative photograph of green rice terraces in Vietnam',
  photoLabel: 'Illustrative photo',
  productDetails: {
    coffee: 'Coffee beans & coffee products',
    rice: 'Rice & grain supply',
    cashew: 'Cashew nuts & cashew products',
    fruit: 'Fruit & fresh produce',
  },
  photoDescriptions: {
    coffee: 'Close-up photograph of roasted coffee beans',
    rice: 'Close-up photograph of white rice grains',
    cashew: 'Cashew nuts in a black ceramic bowl',
    fruit: 'Ripe yellow mangoes in a woven basket',
  },
  hub: 'Connected through transparency',
  chooseMarket: 'Choose a market to explore',
  marketEyebrow: 'SELECTED MARKET',
  marketIntro: 'Find relevant suppliers by agricultural product and your chosen market.',
  productGroups: 'Explore by product',
  mapLabel: 'Vietnamese roots · Global connections',
  mapHint: 'Select a market to see its connection with Vietnam.',
  oceans: { atlantic: 'ATLANTIC OCEAN', indian: 'INDIAN OCEAN', pacific: 'PACIFIC OCEAN' },
  products: { coffee: 'Coffee', rice: 'Rice', cashew: 'Cashews', fruit: 'Fruit' },
  markets: {
    VN: { name: 'Vietnam', short: 'Vietnam', description: 'Domestic market' },
    EU: { name: 'European Union', short: 'Europe', description: 'International market' },
    US: { name: 'United States', short: 'USA', description: 'International market' },
  },
  explore: 'Explore suppliers',
  hint: 'Choose a product and market to explore relevant suppliers.',
  processLink: 'How VYGO works',
  landscapeCaption: 'New connections begin in Vietnamese growing regions.',
  guestHint: 'Explore suppliers without signing in.',
  trustLink: 'Understand supplier verification',
  proofPoints: [
    { title: 'Understand your partner', description: 'Supplier profiles and capabilities' },
    { title: 'Review verification scope', description: 'L0–L3 levels and supporting evidence' },
    { title: 'Agree before you trade', description: 'Offers, quotations and progress' },
  ],
  selected: 'Explore with these filters',
  illustration: 'Illustrative map of connections between Vietnam and international markets.',
}
export const connectionMessages = { vi, en }
export type ConnectionProduct = keyof typeof vi.products
export type ConnectionMarket = keyof typeof vi.markets
