import { useEffect, useRef } from 'react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import type { RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export default function PdfScanPage({ url, onPreview }: { url: string; onPreview: (ready: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let active = true
    let rendering: RenderTask | undefined
    const task = getDocument({ url })
    // A locked PDF must not leave the preview or the verification waiting for a password.
    task.onPassword = () => {
      if (active) onPreview(false)
      void task.destroy().catch(() => {})
    }
    void task.promise
      .then(async (document) => {
        const page = await document.getPage(1)
        const canvas = ref.current
        if (!active || !canvas) return
        const viewport = page.getViewport({ scale: 1 })
        const scaled = page.getViewport({ scale: 720 / Math.max(viewport.width, viewport.height) })
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas unavailable')
        canvas.width = Math.ceil(scaled.width)
        canvas.height = Math.ceil(scaled.height)
        rendering = page.render({ canvas, canvasContext: context, viewport: scaled })
        await rendering.promise
        if (active) onPreview(true)
      })
      .catch(() => {
        if (active) onPreview(false)
      })
    return () => {
      active = false
      rendering?.cancel()
      void task.destroy().catch(() => {})
    }
  }, [url, onPreview])
  return <canvas ref={ref} aria-hidden="true" />
}
