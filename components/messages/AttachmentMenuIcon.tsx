import { MdOutlineCollections, MdOutlineDescription, MdPhotoCamera, MdSort } from 'react-icons/md'

const icons = {
  document: { icon: MdOutlineDescription, color: '#7f66ff' },
  photos: { icon: MdOutlineCollections, color: '#007bfc' },
  camera: { icon: MdPhotoCamera, color: '#ff2e74' },
  poll: { icon: MdSort, color: '#ffb938' },
}

export function AttachmentMenuIcon({ name }: { name: keyof typeof icons }) {
  const { icon: Icon, color } = icons[name]
  return <Icon aria-hidden="true" size={18} style={{ color }}/>
}
