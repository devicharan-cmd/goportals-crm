const sheet = 'M1 5.8c0-1.68 0-2.52.33-3.16a3 3 0 0 1 1.3-1.31C3.29 1 4.13 1 5.8 1h5.55c.98 0 1.47 0 1.93.11.4.1.8.26 1.15.48.4.25.75.6 1.44 1.28L17 4l2.13 2.13a8.36 8.36 0 0 1 1.28 1.44 4 4 0 0 1 .48 1.15c.11.46.11.95.11 1.93v9.55c0 1.68 0 2.52-.33 3.16a3 3 0 0 1-1.3 1.31c-.65.33-1.49.33-3.17.33H5.8c-1.68 0-2.52 0-3.16-.33a3 3 0 0 1-1.31-1.3C1 22.71 1 21.87 1 20.2V5.8Z'
const fold = 'm20.71 8.1-5.97-.03a1 1 0 0 1-1-1l.03-5.82c.21.09.43.2.63.32.4.24.74.58 1.43 1.26L17 4l2.14 2.13c.7.7 1.06 1.04 1.3 1.45a4 4 0 0 1 .27.51Z'

export function GoChatFileIcon({ name }: { name: string }) {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const [color, label] = ['xls', 'xlsx'].includes(ext) ? ['#218d51', 'X']
    : ['doc', 'docx'].includes(ext) ? ['#027eb5', 'W']
    : ['ppt', 'pptx'].includes(ext) ? ['#d24726', 'P']
    : ext === 'pdf' ? ['#d10335', 'PDF']
    : ['zip', 'rar', '7z'].includes(ext) ? ['#757778', ext.toUpperCase()]
    : ['#027eb5', '']
  return <svg aria-hidden="true" width="26" height="31" viewBox="0 0 22 26" className="shrink-0" style={{ color }}>
    <path fill="currentColor" d={sheet}/>
    <path fill="#fff" fillOpacity=".4" d={fold}/>
    {label ? <text x="11" y="20" textAnchor="middle" fill="#fff" fontSize={label.length > 1 ? 7 : 11} fontWeight="700" fontFamily="Arial, sans-serif">{label}</text>
      : <path d="M6 13h10M6 16h10M6 19h6" stroke="#fff" strokeWidth="1.4" strokeLinecap="round"/>}
  </svg>
}
