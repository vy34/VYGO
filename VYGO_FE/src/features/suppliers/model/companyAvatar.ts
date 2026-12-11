const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const MAX_AVATAR_PIXELS = 25_000_000
const AVATAR_SIZE = 512
const AVATAR_QUALITY = 0.85
const acceptedAvatarTypes = ['image/jpeg', 'image/png', 'image/webp']

export const isAcceptedAvatar = (file: File) =>
  acceptedAvatarTypes.includes(file.type) && file.size <= MAX_AVATAR_BYTES && !!file.size

/**
 * Downscales a company photo to at most 512 px on a white background and returns a JPEG data URL.
 * Throws when the image cannot be decoded or exceeds 25 megapixels.
 */
export async function companyAvatarDataUrl(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    if (bitmap.width * bitmap.height > MAX_AVATAR_PIXELS) throw new Error('Image too large')
    const scale = Math.min(1, AVATAR_SIZE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', AVATAR_QUALITY)
  } finally {
    bitmap.close()
  }
}
