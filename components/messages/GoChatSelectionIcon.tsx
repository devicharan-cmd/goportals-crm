import type { SVGProps } from 'react'
import { GoChatSheetPreview } from './GoChatSheetPreview'

type Name = 'add' | 'close' | 'generic' | 'mood' | 'send' | 'sheet'

export function GoChatSelectionIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: Name }) {
  switch (name) {
    case 'add':
      return <svg {...props} viewBox="0 0 24 24" aria-hidden="true" focusable="false" color={props.color ?? '#6b6b6b'}><path fill="currentColor" d="M11 13H6a.97.97 0 0 1-.71-.29A.97.97 0 0 1 5 12c0-.28.1-.52.29-.71.19-.2.43-.29.71-.29h5V6c0-.28.1-.52.29-.71.19-.2.43-.29.71-.29.28 0 .52.1.71.29.2.19.29.43.29.71v5h5c.28 0 .52.1.71.29.2.19.29.43.29.71 0 .28-.1.52-.29.71A.94.94 0 0 1 18 13h-5v5c0 .28-.1.52-.29.71A.94.94 0 0 1 12 19a.97.97 0 0 1-.71-.29A.97.97 0 0 1 11 18v-5Z"></path></svg>
    case 'close':
      return <svg {...props} viewBox="0 0 24 24" aria-hidden="true" focusable="false" color={props.color ?? '#6b6b6b'}><path fill="currentColor" d="m12 13.4-4.9 4.9a.95.95 0 0 1-.7.27.95.95 0 0 1-.7-.27.95.95 0 0 1-.28-.7c0-.28.1-.52.28-.7l4.9-4.9-4.9-4.9a.95.95 0 0 1-.28-.7.95.95 0 0 1 .97-.98c.3 0 .53.1.71.28l4.9 4.9 4.9-4.9a.95.95 0 0 1 .7-.27c.28 0 .52.09.7.27.18.18.27.42.27.7 0 .28-.09.52-.27.7L13.4 12l4.9 4.9c.18.18.27.42.27.7 0 .28-.09.52-.27.7a.95.95 0 0 1-.7.27.95.95 0 0 1-.7-.27L12 13.4Z"></path></svg>
    case 'generic':
      return <svg {...props} viewBox="0 0 88 110" aria-hidden="true" focusable="false" color={props.color ?? '#6b6b6b'}><path fill="#FFF" fillRule="evenodd" stroke="#000" strokeOpacity="0.08" d="M7 2.5h56.93a5.5 5.5 0 0 1 3.89 1.61l15.07 15.07a5.5 5.5 0 0 1 1.61 3.9V104a3.5 3.5 0 0 1-3.5 3.5H7a3.5 3.5 0 0 1-3.5-3.5V6A3.5 3.5 0 0 1 7 2.5z"></path><path fill="#FFF" stroke="#000" strokeOpacity="0.12" d="M65.5 3.5v15a3 3 0 0 0 3 3h15"></path></svg>
    case 'mood':
      return <svg {...props} viewBox="0 0 24 24" aria-hidden="true" focusable="false" color={props.color ?? '#6b6b6b'}><path fill="currentColor" d="M15.5 11c.42 0 .77-.15 1.06-.44.3-.29.44-.64.44-1.06 0-.42-.15-.77-.44-1.06A1.4 1.4 0 0 0 15.5 8c-.420-.77.15-1.06.44-.3.29-.44.64-.44 1.06 0 .42.15.77.44 1.06.29.3.64.44 1.06.44Zm-7 0c.42 0 .77-.15 1.06-.44.3-.29.44-.64.44-1.06 0-.42-.15-.77-.44-1.06A1.4 1.4 0 0 0 8.5 8c-.42 0-.77.15-1.06.44-.3.29-.44.64-.44 1.06 0 .42.15.77.44 1.06.29.3.64.44 1.06.44ZM12 22a10.1 10.1 0 0 1-9.21-6.1A9.74 9.74 0 0 1 2 12a10.1 10.1 0 0 1 6.1-9.21A9.74 9.74 0 0 1 12 2a10.1 10.1 0 0 1 9.21 6.1c.53 1.22.79 2.52.79 3.9s-.26 2.68-.79 3.9a10.1 10.1 0 0 1-5.31 5.31A9.74 9.74 0 0 1 12 22Zm0-2c2.23 0 4.13-.77 5.68-2.32A7.72 7.72 0 0 0 20 12a7.7 7.7 0 0 0-2.32-5.67A7.72 7.72 0 0 0 12 4a7.7 7.7 0 0 0-5.67 2.33A7.72 7.72 0 0 0 4 12c0 2.23.78 4.13 2.33 5.68A7.72 7.72 0 0 0 12 20Zm0-2.5a5.53 5.53 0 0 0 4.65-2.6c.1-.2.1-.4-.02-.6a.57.57 0 0 0-.53-.3H7.9a.6.6 0 0 0-.53.3.6.6 0 0 0-.02.6A5.5 5.5 0 0 0 12 17.5Z"></path></svg>
    case 'send':
      return <svg {...props} viewBox="0 0 24 24" aria-hidden="true" focusable="false" color={props.color ?? '#fff'}><path fill="currentColor" d="M4.4 19.43a.99.99 0 0 1-.95-.1.93.93 0 0 1-.45-.83V14l8-2-8-2V5.5c0-.37.15-.65.45-.84a1 1 0 0 1 .95-.09l15.4 6.5c.42.19.63.5.63.93 0 .43-.21.74-.63.93l-15.4 6.5Z"></path></svg>
    case 'sheet':
      return <GoChatSheetPreview {...props}/>
  }
}

