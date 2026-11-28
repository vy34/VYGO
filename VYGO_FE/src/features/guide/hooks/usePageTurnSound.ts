import { useEffect, useRef } from 'react'

export default function usePageTurnSound() {
  const context = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void context.current?.close().catch(() => {})
    },
    [],
  )
  const play = () => {
    try {
      const audio = (context.current ??= new AudioContext())
      // Called directly by the user's click, key press or swipe to unlock audio.
      void audio
        .resume()
        .then(() => {
          if (audio.state !== 'running') return
          const duration = 0.24
          const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate)
          const samples = buffer.getChannelData(0)
          let previous = 0
          let friction = 0.5
          for (let i = 0; i < samples.length; i++) {
            const noise = Math.random() * 2 - 1
            previous = previous * 0.91 + noise * 0.09
            // Soft, irregular paper friction without a pitched or sweeping hiss.
            friction += (Math.random() - 0.5) * 0.025
            friction = Math.max(0.25, Math.min(0.85, friction))
            samples[i] = (previous * 2.2 + noise * 0.06) * friction
          }
          const source = audio.createBufferSource()
          source.buffer = buffer
          const filter = audio.createBiquadFilter()
          filter.type = 'lowpass'
          filter.Q.value = 0.35
          const now = audio.currentTime
          filter.frequency.value = 1800
          const highpass = audio.createBiquadFilter()
          highpass.type = 'highpass'
          highpass.frequency.value = 350
          const gain = audio.createGain()
          gain.gain.setValueAtTime(0, now)
          gain.gain.linearRampToValueAtTime(0.14, now + 0.015)
          gain.gain.linearRampToValueAtTime(0.07, now + 0.07)
          gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
          source.connect(highpass).connect(filter).connect(gain).connect(audio.destination)
          source.onended = () => {
            source.disconnect()
            highpass.disconnect()
            filter.disconnect()
            gain.disconnect()
          }
          source.start(now)
        })
        .catch(() => {})
    } catch {
      /* Page navigation still works when browser audio is unavailable. */
    }
  }
  return { play }
}
