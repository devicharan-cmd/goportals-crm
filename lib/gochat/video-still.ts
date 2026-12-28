'use client'

// Decode one frame for a thumbnail without playing the video.
export function goChatVideoStill(file: File): Promise<string | null> {
  return new Promise(resolve => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    let finished = false
    const finish = (value: string | null) => {
      if (finished) return
      finished = true
      window.clearTimeout(timer)
      video.removeAttribute('src'); video.load()
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 5000)
    video.muted = true
    video.preload = 'auto'
    video.onerror = () => finish(null)
    video.onloadeddata = () => {
      try {
        if (!video.videoWidth || !video.videoHeight) return finish(null)
        const canvas = document.createElement('canvas')
        const scale = Math.min(1, 320 / video.videoWidth, 240 / video.videoHeight)
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = canvas.toDataURL('image/jpeg', 0.65)
        finish(image.length <= 65536 ? image : null)
      } catch { finish(null) }
    }
    video.src = url
  })
}
