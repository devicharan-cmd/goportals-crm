import type { SVGProps } from 'react'
import { MdAdd, MdClose, MdDescription, MdOutlineMood } from 'react-icons/md'
import { TbSend } from 'react-icons/tb'
import { GoChatSheetPreview } from './GoChatSheetPreview'

type Name = 'add' | 'close' | 'generic' | 'mood' | 'send' | 'sheet'

const icons = {
  add: MdAdd,
  close: MdClose,
  generic: MdDescription,
  mood: MdOutlineMood,
  send: TbSend,
}

export function GoChatSelectionIcon({ name, width, height, style, ...props }: SVGProps<SVGSVGElement> & { name: Name }) {
  if (name === 'sheet') return <GoChatSheetPreview width={width} height={height} style={style} {...props}/>
  const Icon = icons[name]
  return <Icon aria-hidden="true" focusable="false" color={name === 'send' ? '#fff' : '#6b6b6b'}
    style={{ width, height, ...style }} {...props}/>
}
