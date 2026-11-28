import { countries } from '../../../shared/data/countries'
import type { StorefrontLookupChoice } from '../components/StorefrontMultiLookup'

export const servedMarketChoices: StorefrontLookupChoice[] = [
  ['EU', 'Liên minh châu Âu (EU)', 'European Union (EU)'],
  ['ASEAN', 'Đông Nam Á (ASEAN)', 'Southeast Asia (ASEAN)'],
  ...countries.map((country) => [country.code, country.vi, country.en] as const),
]

export const customerSegmentChoices: StorefrontLookupChoice[] = [
  ['importer', 'Nhà nhập khẩu', 'Importers'],
  ['distributor', 'Nhà phân phối', 'Distributors'],
  ['wholesaler', 'Nhà bán buôn', 'Wholesalers'],
  ['retailer', 'Nhà bán lẻ', 'Retailers'],
  ['supermarket', 'Siêu thị / Chuỗi cửa hàng', 'Supermarkets / Retail chains'],
  ['processor', 'Nhà máy chế biến', 'Processing factories'],
  ['manufacturer', 'Doanh nghiệp sản xuất', 'Manufacturers'],
  ['food-service', 'Nhà hàng / Khách sạn / Dịch vụ ăn uống', 'Restaurants / Hotels / Food services'],
  ['cooperative', 'Hợp tác xã', 'Cooperatives'],
  ['e-commerce', 'Doanh nghiệp thương mại điện tử', 'E-commerce businesses'],
  ['consumer', 'Khách hàng cá nhân', 'Individual customers'],
  ['other', 'Nhóm khách hàng khác', 'Other customer segments'],
]
