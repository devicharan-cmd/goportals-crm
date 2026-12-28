'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { Video } from 'lucide-react'
import { goChatVideoStill } from '@/lib/gochat/video-still'

export function GoChatVideoStill({ file, compact = false }: { file: File; compact?: boolean }) {
  const [image, setImage] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setImage(null)
    void goChatVideoStill(file).then(value => { if (live) setImage(value) })
    return () => { live = false }
  }, [file])
  return image ? <Image src={image} alt="Video thumbnail" width={compact ? 85 : 320} height={compact ? 85 : 240}
    unoptimized className={compact ? 'h-full w-full object-cover' : 'max-h-full max-w-full object-contain'}/>
    : <Video aria-label="Video thumbnail unavailable" size={compact ? 24 : 36}/>
}
