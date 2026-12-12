import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { productExperienceApi } from '../../catalog/model/productContent'
import YouTubeVideo from './YouTubeVideo'
import { youtubeVideoId } from '../model/youtubeUrl'

export default function StorefrontVideo({
  assetId,
  youtubeUrl,
  onYoutubeChange,
  vi,
  busy,
  canUpload,
  onUpload,
  onRemove,
}: {
  assetId: string | null
  vi: boolean
  busy: boolean
  canUpload: boolean
  youtubeUrl: string | null
  onYoutubeChange: (url: string) => void
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ id: string; url?: string; error?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!assetId) return
    const controller = new AbortController()
    let url: string | undefined
    void productExperienceApi
      .preview(assetId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setPreview({ id: assetId, url })
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview({ id: assetId, error: true })
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [assetId, attempt])
  const current = preview?.id === assetId ? preview : null
  return (
    <div className="form-field sp-video-field">
      <label htmlFor="storefront-youtube">{vi ? 'Video giới thiệu' : 'Introduction video'}</label>
      <div className="sp-video-content">
        <input
          id="storefront-youtube"
          className="sp-youtube-input"
          type="url"
          value={youtubeUrl ?? ''}
          maxLength={500}
          placeholder={vi ? 'Dán link YouTube' : 'Paste a YouTube link'}
          aria-label={vi ? 'Link video YouTube' : 'YouTube video link'}
          aria-invalid={!!youtubeUrl?.trim() && !youtubeVideoId(youtubeUrl)}
          aria-describedby={youtubeUrl?.trim() && !youtubeVideoId(youtubeUrl) ? 'storefront-youtube-error' : undefined}
          disabled={busy}
          onChange={(event) => onYoutubeChange(event.target.value)}
        />
        {!!youtubeUrl?.trim() && !youtubeVideoId(youtubeUrl) && (
          <p id="storefront-youtube-error" className="field-error" role="alert">
            {vi ? 'Nhập link video YouTube hợp lệ.' : 'Enter a valid YouTube video link.'}
          </p>
        )}
        {youtubeUrl && (
          <YouTubeVideo
            url={youtubeUrl}
            title={vi ? 'Video giới thiệu nhà cung cấp' : 'Supplier introduction video'}
          />
        )}
        {assetId &&
          (current?.url ? (
            <video
              key={current.url}
              className="storefront-video"
              src={current.url}
              controls
              playsInline
              preload="metadata"
              aria-label={vi ? 'Video giới thiệu nhà cung cấp' : 'Supplier introduction video'}
            />
          ) : current?.error ? (
            <ToastNotice variant="error">
              {vi ? 'Chưa tải được video.' : 'Could not load the video.'}{' '}
              <button
                type="button"
                className="sp-text-button"
                onClick={() => {
                  setPreview(null)
                  setAttempt((value) => value + 1)
                }}
              >
                {vi ? 'Thử lại' : 'Retry'}
              </button>
            </ToastNotice>
          ) : (
            <p role="status">{vi ? 'Đang tải video xem trước…' : 'Loading video preview…'}</p>
          ))}
        <div className="sp-video-controls">
          <input
            ref={input}
            id="storefront-video"
            className="sp-video-input"
            type="file"
            accept="video/mp4,.mp4"
            disabled={busy || !canUpload}
            aria-describedby="storefront-video-hint"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onUpload(file)
              event.target.value = ''
            }}
          />
          <button type="button" className="button" disabled={busy || !canUpload} onClick={() => input.current?.click()}>
            {busy
              ? vi
                ? 'Đang tải video…'
                : 'Uploading video…'
              : assetId
                ? vi
                  ? 'Đổi video'
                  : 'Replace video'
                : vi
                  ? 'Tải video lên'
                  : 'Upload video'}
          </button>
          {(assetId || youtubeUrl) && (
            <button type="button" className="sp-text-button" disabled={busy} onClick={onRemove}>
              {vi ? 'Gỡ video' : 'Remove video'}
            </button>
          )}
        </div>
        <p id="storefront-video-hint" className="field-hint">
          {!canUpload
            ? vi
              ? 'Dán link YouTube hoặc lưu hồ sơ lần đầu để tải MP4.'
              : 'Paste a YouTube link, or save your profile before uploading an MP4.'
            : vi
              ? 'Dùng link YouTube hoặc MP4 tối đa 25 MB · Bấm Lưu để cập nhật.'
              : 'Use a YouTube link or an MP4 up to 25 MB · Save to update.'}
        </p>
      </div>
    </div>
  )
}
