import { useId, type SVGProps } from 'react'

// Inline markup captured from the signed-in WhatsApp Web spreadsheet preview.
export function GoChatSheetPreview(props: SVGProps<SVGSVGElement>) {
  const pathId = useId().replace(/:/g, '')
  return <svg {...props} viewBox="0 0 110 88" width="110" height="88" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
<defs>
<path id={pathId} d="M3 0h80.93a5 5 0 0 1 3.53 1.46l15.08 15.08a5 5 0 0 1 1.46 3.53V77a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3z">
</path>
</defs>
<g fill="none" fillRule="evenodd" transform="translate(4 3)">
<use href={`#${pathId}`} fill="#000" filter="url(#WAWebPreviewSheetIcon__filter-3)">
</use>
<use href={`#${pathId}`} fill="#FFF">
</use>
<path fill="url(#WAWebPreviewSheetIcon__linearGradient-1)" stroke="#000" strokeOpacity="0.08" d="M3-.5h80.93a5.5 5.5 0 0 1 3.89 1.61l15.07 15.07a5.5 5.5 0 0 1 1.61 3.9V77a3.5 3.5 0 0 1-3.5 3.5H3A3.5 3.5 0 0 1-.5 77V3A3.5 3.5 0 0 1 3-.5z">
</path>
<rect width="16" height="6" x="14" y="22" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="22" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="22" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="22" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="14" y="12" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="12" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="12" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="12" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="14" y="32" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="32" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="32" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="32" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="14" y="42" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="42" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="42" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="42" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="14" y="52" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="52" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="52" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="52" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="14" y="62" fill="#000" fillOpacity="0.2" rx="0.5">
</rect>
<rect width="16" height="6" x="34" y="62" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="54" y="62" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<rect width="16" height="6" x="74" y="62" fill="#000" fillOpacity="0.1" rx="0.5">
</rect>
<path fill="#FFF" stroke="#000" strokeOpacity="0.12" d="M85.5.5v15a3 3 0 0 0 3 3h15">
</path>
</g>
</svg>
}
