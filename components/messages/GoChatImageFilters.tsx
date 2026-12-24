'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { Check } from 'lucide-react'
import { IMAGE_FILTERS } from '@/lib/gochat/image-markup'

export function GoChatImageFilters({ file, value, onChange }: {
  file: File; value: string; onChange: (filter: string) => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return <div className="gochat-image-filter-scroll">
    <div className="gochat-image-filter-strip" role="group" aria-label="Image filters">
      {IMAGE_FILTERS.map(filter => <button key={filter.name} type="button" aria-label={filter.name + ' filter'}
        aria-pressed={value === filter.css} className="gochat-image-filter-option" onClick={() => onChange(filter.css)}>
        <span className="gochat-image-filter-thumb">
          {url && <Image src={url} alt="" width={64} height={64} unoptimized draggable={false} style={{ filter: filter.css }}/>}
          {value === filter.css && <span className="gochat-image-filter-check"><Check size={24}/></span>}
        </span>
        <span>{filter.name}</span>
      </button>)}
    </div>
  </div>
}
