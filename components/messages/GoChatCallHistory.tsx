import { PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react'

export function parseCallHistory(body: string) {
  const match = /^(Missed (?:voice|video) call|(?:voice|video) call (?:ended|declined|disconnected))(.*)$/i.exec(body)
  if (!match) return null
  const seconds = /(?:^|\D)(\d+)\s*sec(?:onds?)?\s*$/i.exec(match[2])
  const status = /missed/i.test(match[1]) ? 'missed' : /declined/i.test(match[1]) ? 'declined' : /disconnected/i.test(match[1]) ? 'disconnected' : 'ended'
  return { status, seconds: seconds ? Number(seconds[1]) : null, media: /video call/i.test(match[1]) ? 'video' : 'voice' } as const
}

export function callDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return [minutes ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : '',
    remainder || !minutes ? `${remainder} ${remainder === 1 ? 'second' : 'seconds'}` : ''].filter(Boolean).join(' ')
}

export function CallHistoryIcon({ outgoing, missed, size = 18 }: { outgoing: boolean; missed: boolean; size?: number }) {
  const Icon = missed ? PhoneMissed : outgoing ? PhoneOutgoing : PhoneIncoming
  return <Icon size={size} strokeWidth={size <= 16 ? 1.8 : 2.2} className={missed ? 'text-[#d94b4b]' : size <= 16 ? 'text-[#66726c]' : 'text-[#182229]'} aria-hidden="true"/>
}

export function CallHistoryCard({ body, outgoing, createdAt, onCall }: {
  body: string; outgoing: boolean; createdAt: string; onCall: () => void
}) {
  const call = parseCallHistory(body)
  if (!call) return null
  const subtitle = call.status === 'missed' ? 'Missed' : call.status === 'declined' ? 'Declined'
    : call.status === 'disconnected' ? 'Disconnected' : call.seconds !== null ? callDuration(call.seconds) : 'Call ended'
  const time = new Date(createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase().replace(/[\u00a0\u202f]/g, ' ')
  return <div className={`w-[min(280px,85%)] rounded-lg p-1 shadow-sm ${outgoing ? 'bg-[#d9fdd3]' : 'bg-white'}`}>
    <button type="button" onClick={onCall} className="flex w-full cursor-pointer items-center gap-3 rounded-md bg-black/[0.055] px-3 py-3 text-left hover:bg-black/[0.09]" aria-label={'Start ' + call.media + ' call'}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">{call.media === 'video' ? <Video size={21}/> : <CallHistoryIcon outgoing={outgoing} missed={call.status === 'missed' || call.status === 'declined'} size={21}/>}</span>
      <span className="min-w-0"><span className="block text-base font-medium text-[#111b21]">{call.media === 'video' ? 'Video' : 'Voice'} call</span><span className="block text-sm text-[#54656f]">{subtitle}</span></span>
    </button>
    <time dateTime={createdAt} className="block px-1 pt-1 text-right text-[11px] text-[#54656f]">{time}</time>
  </div>
}
