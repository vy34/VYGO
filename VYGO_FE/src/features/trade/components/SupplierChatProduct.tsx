import { useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

export type ChatProduct = { id: string; name: string }
const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

// Support earlier product enquiries as well, without displaying their raw URL.
export function readProductMessage(text: string): { product: ChatProduct; caption: string } | null {
  const match =
    /^(?:Tôi muốn hỏi về sản phẩm|I would like to ask about): ([^\r\n]+)\r?\n(?:https?:\/\/[^\s/]+)?\/products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?(?:\r?\n\r?\n([\s\S]*))?$/i.exec(
      text.trim(),
    )
  return match ? { product: { id: match[2], name: match[1] }, caption: match[3] ?? '' } : null
}

export function writeProductMessage(product: ChatProduct, caption: string, vi: boolean) {
  return `${vi ? 'Tôi muốn hỏi về sản phẩm' : 'I would like to ask about'}: ${product.name.replace(/[\r\n]+/g, ' ')}\n/products/${product.id}${caption ? `\n\n${caption}` : ''}`
}

export default function SupplierChatProduct({ product, vi }: { product: ChatProduct; vi: boolean }) {
  const [failedImage, setFailedImage] = useState<string | null>(null)
  return (
    <Link className="supplier-product-card" to={`/products/${encodeURIComponent(product.id)}`}>
      <span className="supplier-product-picture">
        {failedImage !== product.id ? (
          <img
            src={`${apiBase}/api/v1/products/${encodeURIComponent(product.id)}/image`}
            alt=""
            onError={() => setFailedImage(product.id)}
          />
        ) : (
          <OverviewIcon name="briefcase" size={24} />
        )}
      </span>
      <span className="supplier-product-copy">
        <small>{vi ? 'Sản phẩm đang trao đổi' : 'Product enquiry'}</small>
        <strong>{product.name}</strong>
        <span>{vi ? 'Xem sản phẩm' : 'View product'} →</span>
      </span>
    </Link>
  )
}
