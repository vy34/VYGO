import type { Product } from '../api/catalogApi'

export type MarketProductReference = {
  image: string
  unitVi: string
  unitEn: string
  packagingVi: string
  packagingEn: string
  retailPrice: number
  retailUnitVi: string
  retailUnitEn: string
  retailerUrl: string
  manufacturerUrl: string
  checkedOn: string
  descriptionVi: string
  descriptionEn: string
  details: { vi: string; en: string; valueVi: string; valueEn: string }[]
}

const references: { terms: string[]; info: MarketProductReference }[] = [
  {
    terms: ['hao hao premium'],
    info: {
      image: '/images/products/hao-hao-premium-tom-chua-cay.png',
      unitVi: 'gói',
      unitEn: 'pack',
      packagingVi: 'Gói 86 g · thùng 30 gói',
      packagingEn: '86 g pack · case of 30',
      retailPrice: 7500,
      retailUnitVi: 'gói',
      retailUnitEn: 'pack',
      retailerUrl: 'https://cooponline.vn/mi-hao-hao-premium-vi-mi-tom-chua-cay-goi-86g--s251108291',
      manufacturerUrl: 'https://acecookvietnam.vn/product/mi-hao-hao-premium/',
      checkedOn: '2026-11-27',
      descriptionVi:
        'Mì ăn liền Hảo Hảo Premium vị tôm chua cay, với gói súp lớn đậm đà. Sản phẩm do Acecook Việt Nam sản xuất.',
      descriptionEn:
        'Hao Hao Premium instant noodles in hot and sour shrimp flavour, with a rich soup sachet. Made by Acecook Vietnam.',
      details: [
        { vi: 'Khối lượng', en: 'Net weight', valueVi: '86 g/gói', valueEn: '86 g/pack' },
        { vi: 'Quy cách thùng', en: 'Case pack', valueVi: '30 gói', valueEn: '30 packs' },
        { vi: 'Thời gian chế biến', en: 'Preparation', valueVi: 'Khoảng 3 phút', valueEn: 'About 3 minutes' },
        {
          vi: 'Giá bán lẻ tham khảo',
          en: 'Indicative retail price',
          valueVi: '7.500 ₫/gói',
          valueEn: 'VND 7,500/pack',
        },
      ],
    },
  },
  {
    terms: ['pho de nhat', 'đệ nhất'],
    info: {
      image: '/images/products/pho-de-nhat-pho-bo.png',
      unitVi: 'gói',
      unitEn: 'pack',
      packagingVi: 'Gói 68 g · thùng 30 gói',
      packagingEn: '68 g pack · case of 30',
      retailPrice: 7800,
      retailUnitVi: 'gói',
      retailUnitEn: 'pack',
      retailerUrl: 'https://cooponline.vn/pho-de-nhat-vi-bo-thung-30-goi-x-68g--s250100261',
      manufacturerUrl: 'https://acecookvietnam.vn/product/pho-de-nhat/',
      checkedOn: '2026-11-27',
      descriptionVi:
        'Phở ăn liền Đệ Nhất vị phở bò. Acecook giới thiệu nước cốt xương thật, thịt thật được ninh 12 giờ.',
      descriptionEn:
        'De Nhat instant beef pho. Acecook describes its broth as made with real bones and meat simmered for 12 hours.',
      details: [
        { vi: 'Khối lượng', en: 'Net weight', valueVi: '68 g/gói', valueEn: '68 g/pack' },
        { vi: 'Quy cách thùng', en: 'Case pack', valueVi: '30 gói × 68 g', valueEn: '30 packs × 68 g' },
        { vi: 'Hạn sử dụng', en: 'Shelf life', valueVi: '8 tháng', valueEn: '8 months' },
        {
          vi: 'Giá bán lẻ tham khảo',
          en: 'Indicative retail price',
          valueVi: '234.000 ₫/thùng 30 gói (≈ 7.800 ₫/gói)',
          valueEn: 'VND 234,000/case of 30 (≈ VND 7,800/pack)',
        },
      ],
    },
  },
  {
    terms: ['modern lau thai tom', 'modern thai shrimp'],
    info: {
      image: '/images/products/modern-lau-thai-tom.png',
      unitVi: 'ly',
      unitEn: 'cup',
      packagingVi: 'Ly 67 g · thùng 24 ly',
      packagingEn: '67 g cup · case of 24',
      retailPrice: 7700,
      retailUnitVi: 'ly',
      retailUnitEn: 'cup',
      retailerUrl: 'https://cooponline.vn/mi-modern-lau-thai-tom-ly-65g--s250100244',
      manufacturerUrl: 'https://acecookvietnam.vn/product/mi-ly-modern/',
      checkedOn: '2026-11-27',
      descriptionVi:
        'Mì ly Modern hương vị lẩu Thái tôm, khối lượng tịnh 67 g. Quy cách thùng theo thông tin sản phẩm của Acecook.',
      descriptionEn:
        'Modern cup noodles in Thai shrimp hotpot flavour, net weight 67 g. Case pack follows Acecook product information.',
      details: [
        { vi: 'Khối lượng', en: 'Net weight', valueVi: '67 g/ly', valueEn: '67 g/cup' },
        { vi: 'Quy cách thùng', en: 'Case pack', valueVi: '24 ly', valueEn: '24 cups' },
        { vi: 'Giá bán lẻ tham khảo', en: 'Indicative retail price', valueVi: '7.700 ₫/ly', valueEn: 'VND 7,700/cup' },
      ],
    },
  },
  {
    terms: ['hao hao tom chua cay', 'hao hao hot and sour shrimp'],
    info: {
      image: '/images/products/hao-hao-tom-chua-cay.png',
      unitVi: 'gói',
      unitEn: 'pack',
      packagingVi: 'Gói 75 g · thùng 30 gói',
      packagingEn: '75 g pack · case of 30',
      retailPrice: 4100,
      retailUnitVi: 'gói',
      retailUnitEn: 'pack',
      retailerUrl: 'https://cooponline.vn/mi-hao-hao-vi-tom-chua-cay-goi-75g--s250100224',
      manufacturerUrl: 'https://acecookvietnam.vn/product/mi-hao-hao/',
      checkedOn: '2026-11-27',
      descriptionVi:
        'Mì Hảo Hảo vị tôm chua cay gói 75 g. Hướng dẫn sử dụng của nhà sản xuất là chế nước sôi và chờ khoảng 3 phút.',
      descriptionEn:
        'Hao Hao instant noodles in hot and sour shrimp flavour, 75 g pack. The manufacturer suggests adding boiling water and waiting about 3 minutes.',
      details: [
        { vi: 'Khối lượng', en: 'Net weight', valueVi: '75 g/gói', valueEn: '75 g/pack' },
        { vi: 'Quy cách thùng', en: 'Case pack', valueVi: '30 gói', valueEn: '30 packs' },
        { vi: 'Hạn sử dụng', en: 'Shelf life', valueVi: '5 tháng', valueEn: '5 months' },
        {
          vi: 'Giá bán lẻ tham khảo',
          en: 'Indicative retail price',
          valueVi: '4.100 ₫/gói',
          valueEn: 'VND 4,100/pack',
        },
      ],
    },
  },
  {
    terms: ['mien phu huong', 'phu huong pork rib'],
    info: {
      image: '/images/products/mien-phu-huong-suon-heo.png',
      unitVi: 'gói',
      unitEn: 'pack',
      packagingVi: 'Gói 55 g · thùng 24 gói',
      packagingEn: '55 g pack · case of 24',
      retailPrice: 12200,
      retailUnitVi: 'gói',
      retailUnitEn: 'pack',
      retailerUrl: 'https://cooponline.vn/mien-phu-huong-suon-heo-goi-55g--s250100237',
      manufacturerUrl: 'https://acecookvietnam.vn/product/mien-phu-huong/',
      checkedOn: '2026-11-27',
      descriptionVi: 'Miến ăn liền Phú Hương hương vị sườn heo, khối lượng 55 g. Hướng dẫn chế biến khoảng 3 phút.',
      descriptionEn:
        'Phu Huong instant glass noodles in pork rib flavour, 55 g pack. Preparation takes about 3 minutes.',
      details: [
        { vi: 'Khối lượng', en: 'Net weight', valueVi: '55 g/gói', valueEn: '55 g/pack' },
        { vi: 'Quy cách thùng', en: 'Case pack', valueVi: '24 gói', valueEn: '24 packs' },
        { vi: 'Hạn sử dụng', en: 'Shelf life', valueVi: '8 tháng', valueEn: '8 months' },
        {
          vi: 'Giá bán lẻ tham khảo',
          en: 'Indicative retail price',
          valueVi: '12.200 ₫/gói',
          valueEn: 'VND 12,200/pack',
        },
      ],
    },
  },
]

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi')
}

export function marketProductReference(product: Pick<Product, 'nameVi' | 'nameEn'>): MarketProductReference | null {
  const names = normalize(`${product.nameVi} ${product.nameEn ?? ''}`)
  return references.find(({ terms }) => terms.some((term) => names.includes(normalize(term))))?.info ?? null
}
