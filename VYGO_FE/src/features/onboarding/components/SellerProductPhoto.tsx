import { useSellerFileUrl } from '../hooks/useSellerFileUrl'
import { sellerCategories } from '../model/sellerOnboarding'
import type { SellerProduct } from '../model/sellerOnboarding'

/** Product photo from local storage, falling back to the category illustration. */
export default function SellerProductPhoto({ userId, product }: { userId: string; product: SellerProduct }) {
  const { url } = useSellerFileUrl(userId, product.image)
  const category = sellerCategories.find((c) => c[0] === product.category)
  return (
    <img
      className="seller-product-photo"
      src={url || `/images/connection/${category?.[3] ?? 'rice'}.jpg`}
      alt={product.name}
    />
  )
}
