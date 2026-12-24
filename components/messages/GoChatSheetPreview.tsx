import type { SVGProps } from 'react'
import { TbFileSpreadsheet } from 'react-icons/tb'

export function GoChatSheetPreview({ width = 110, height = 88, style, ...props }: SVGProps<SVGSVGElement>) {
  return <TbFileSpreadsheet aria-hidden="true" style={{ width, height, ...style }} {...props}/>
}
