import { MdInfoOutline } from 'react-icons/md'
import { RiDeleteBin6Line } from 'react-icons/ri'
import { TbCornerUpLeft, TbCornerUpRightDouble, TbCopy, TbMessage, TbUserShare } from 'react-icons/tb'

const icons = {
  message: TbMessage,
  info: MdInfoOutline,
  reply: TbCornerUpLeft,
  private: TbUserShare,
  copy: TbCopy,
  forward: TbCornerUpRightDouble,
  delete: RiDeleteBin6Line,
}

export function GoChatForwardIcon({ size = 20 }: { size?: number }) {
  return <TbCornerUpRightDouble aria-hidden="true" size={size}/>
}

export function GoChatMenuIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name]
  return <span aria-hidden="true" className="flex w-10 shrink-0 items-center justify-center"><Icon size={18}/></span>
}
