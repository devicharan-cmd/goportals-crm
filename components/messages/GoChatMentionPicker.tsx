'use client'

import { Avatar } from '@/components/ui/primitives'
import type { AppRole } from '@/types/database'
import type { Person } from './MessagesView'
import styles from './GoChatMentionPicker.module.css'

export function GoChatMentionPicker({ members, showAll, index, onHighlight, onPick }: {
  members: Person[]
  showAll: boolean
  index: number
  onHighlight: (index: number) => void
  onPick: (name: string, id: string | null) => void
}) {
  const rows = [...(showAll ? [{ key: 'all', name: 'all', person: null }] : []),
    ...members.map(person => ({ key: person.id, name: person.name, person }))]
  return <div role="listbox" aria-label="Mention people" className={styles.picker}>
    {rows.map((row, i) => <button key={row.key} type="button" role="option" aria-selected={index === i}
      onMouseDown={event => event.preventDefault()} onMouseEnter={() => onHighlight(i)} onClick={() => onPick(row.name, row.person?.id ?? null)}
      className={styles.option}>
      <span className={styles.row}>
        <span className={`${styles.avatar} ${row.person ? '' : styles.allAvatar}`}>
          {row.person
            ? <Avatar name={row.person.name} src={row.person.avatar} role={row.person.role as AppRole | undefined} />
            : <svg aria-hidden="true" viewBox="-8 -8 40 40" width="32" height="32" fill="currentColor">
                <path d="M1 17.2c0-.57.15-1.09.44-1.56a2.9 2.9 0 0 1 1.16-1.09 13.76 13.76 0 0 1 9.65-1.16c1.07.26 2.12.64 3.15 1.16.48.25.87.61 1.16 1.09.3.47.44 1 .44 1.56v.8c0 .55-.2 1.02-.59 1.41-.39.4-.86.59-1.41.59H3c-.55 0-1.02-.2-1.41-.59-.4-.39-.59-.86-.59-1.41v-.8ZM18.45 20a3.65 3.65 0 0 0 .55-2v-1a4 4 0 0 0-.61-2.11 5.4 5.4 0 0 0-1.74-1.74 12.61 12.61 0 0 1 4.5 1.4c.6.33 1.06.7 1.38 1.11.31.41.47.86.47 1.34v1c0 .55-.2 1.02-.59 1.41-.39.4-.86.59-1.41.59h-2.55ZM9 12a3.9 3.9 0 0 1-2.83-1.18A3.85 3.85 0 0 1 5 8c0-1.1.4-2.04 1.17-2.83A3.85 3.85 0 0 1 9 4c1.1 0 2.04.4 2.82 1.17A3.85 3.85 0 0 1 13 8c0 1.1-.4 2.04-1.18 2.82A3.85 3.85 0 0 1 9 12Zm10-4c0 1.1-.4 2.04-1.18 2.82a3.85 3.85 0 0 1-3.52 1.12 6.13 6.13 0 0 1-.7-.14A5.95 5.95 0 0 0 15 8a5.76 5.76 0 0 0-1.4-3.8c.23-.08.47-.14.7-.16.23-.03.47-.04.7-.04 1.1 0 2.04.4 2.82 1.17A3.85 3.85 0 0 1 19 8Z"/>
              </svg>}
        </span>
        <span className={styles.label}>
          <span className={row.person ? styles.personName : styles.name}>{row.name}</span>
          {!row.person && <span className={styles.description}>Mention all members in this chat</span>}
        </span>
      </span>
    </button>)}
  </div>
}
