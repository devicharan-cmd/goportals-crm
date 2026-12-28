'use client'

import { MdDescription, MdInsertDriveFile } from 'react-icons/md'
import { useId } from 'react'
import { goChatReferenceFont } from './gochat-reference-font'

const WHATSAPP_PDF_RED = '#D10335'
const WHATSAPP_TEXT_BLUE = '#027eb5'

export function GoChatFileIcon({ name, selection = false }: { name: string; selection?: boolean }) {
  const foldShadowId = useId().replace(/:/g, '')
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const isPdf = ext === 'pdf'
  const isTxt = ext === 'txt'
  const selectionMedia = selection && ['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp', 'heic', 'heif', 'tif', 'tiff',
    'mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v', 'mpg', 'mpeg', '3gp'].includes(ext)
  const [color, label] = selectionMedia ? ['#757778', ext.toUpperCase().slice(0, 3)]
    : ['xls', 'xlsx'].includes(ext) ? ['#218d51', 'X']
    : ['doc', 'docx'].includes(ext) ? ['#027eb5', 'W']
    : ['ppt', 'pptx'].includes(ext) ? ['#d24726', 'P']
    : isPdf ? [WHATSAPP_PDF_RED, 'PDF']
    : isTxt ? [WHATSAPP_TEXT_BLUE, '']
    : ['zip', 'rar', '7z'].includes(ext) ? ['#757778', ext.toUpperCase()]
    : ['#027eb5', '']
  const Icon = label ? MdInsertDriveFile : MdDescription
  return <span aria-hidden="true" className={`gochat-file-icon relative inline-flex h-[31px] w-[26px] shrink-0 ${goChatReferenceFont.className}`} style={{ color }}>
    {isPdf || isTxt ? <svg className="pointer-events-none shrink-0 h-[31px] w-[26px]" viewBox="0 0 22 26" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id={foldShadowId} x="13.24" y="1.25" width="7.97" height="7.84" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feDropShadow dx="0" dy="0.5" stdDeviation="0.25" floodColor="#000" floodOpacity="0.25"/>
        </filter>
      </defs>
      <path fill={color} d="M1 5.8c0-1.68 0-2.52.33-3.16a3 3 0 0 1 1.3-1.31C3.29 1 4.13 1 5.8 1h5.55c.98 0 1.47 0 1.93.11.4.1.8.26 1.15.48.4.25.75.6 1.44 1.28L17 4l2.13 2.13a8.36 8.36 0 0 1 1.28 1.44 4 4 0 0 1 .48 1.15c.11.46.11.95.11 1.93v9.55c0 1.68 0 2.52-.33 3.16a3 3 0 0 1-1.3 1.31c-.65.33-1.49.33-3.17.33H5.8c-1.68 0-2.52 0-3.16-.33a3 3 0 0 1-1.31-1.3C1 22.71 1 21.87 1 20.2V5.8Z"/>
      <g filter={`url(#${foldShadowId})`}>
        <path d="m20.71 8.1-5.97-.03a1 1 0 0 1-1-1l.03-5.82c.21.09.43.2.63.32.4.24.74.58 1.43 1.26L17 4l2.14 2.13c.7.7 1.06 1.04 1.3 1.45a4 4 0 0 1 .27.51Z" fill={isPdf ? '#E36886' : '#62afd0'}/>
      </g>
      {isPdf && <text x="11" y="20.8" textAnchor="middle" fill="white" fontFamily="Arial, sans-serif" fontSize="6.8" fontWeight="700">PDF</text>}
      {isTxt && <g fill="white" stroke="white" strokeLinecap="round" strokeWidth="0.7" aria-hidden="true">
        <path d="M4.4 13.5h6.2M4.4 16.7h12.4M4.4 19.9h12.4"/>
      </g>}
    </svg> : <><Icon size={30} viewBox="3 1 18 22" preserveAspectRatio="none" className="shrink-0"
      style={{ width: 26, height: 30, flexShrink: 0 }}/>
    <span className="pointer-events-none absolute" style={{
      left: '14.44px', top: '3.41px', width: '7.95px', height: '7.5px',
      backgroundColor: 'color-mix(in srgb, currentColor 60%, white)',
      clipPath: 'polygon(0 0, 100% 100%, 0 100%)',
    }}/></>}
    {label && !isPdf && <span className="pointer-events-none absolute inset-x-0 text-center font-semibold leading-none text-white"
      style={{ bottom: '6.14px', fontSize: label.length === 1 ? 12 : label === 'PDF' ? 8 : 7 }}>{label}</span>}
  </span>
}
