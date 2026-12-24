import type { SVGProps } from 'react'
import { MdAutoFixHigh, MdBlurOn, MdClose, MdCropRotate, MdOutlineCropDin, MdOutlineFileDownload, MdOutlineRotate90DegreesCcw, MdOutlineRotate90DegreesCw, MdOutlineMood } from 'react-icons/md'
import { TbArrowBackUp, TbArrowForwardUp, TbCopy } from 'react-icons/tb'
import { RiPencilLine } from 'react-icons/ri'

const icons = {
  close: MdClose,
  undo: TbArrowBackUp,
  redo: TbArrowForwardUp,
  crop: MdCropRotate,
  copy: TbCopy,
  download: MdOutlineFileDownload,
  rotateLeft: MdOutlineRotate90DegreesCcw,
  rotateRight: MdOutlineRotate90DegreesCw,
  filter: MdAutoFixHigh,
  paint: RiPencilLine,
  shapes: MdOutlineCropDin,
  blur: MdBlurOn,
  emoji: MdOutlineMood,
}

export function GoChatEditorIcon({ name, size = 24, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof icons; size?: number }) {
  const Icon = icons[name]
  return <Icon size={size} aria-hidden="true" {...props}/>
}
