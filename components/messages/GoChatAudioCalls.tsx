'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { ChevronDown, Mic, MicOff, PhoneOff, Phone, UserPlus, X, Volume2, VolumeX, Minimize2, Maximize2 } from 'lucide-react'
import { Room, RoomEvent } from 'livekit-client'
import { createClient } from '@/lib/supabase/client'

export type AudioCallChat = { id: string; kind: 'direct' | 'group'; title: string; members: { id: string; name: string; avatar: string | null }[] }
type CallPerson = { id: string; name: string; avatar: string | null; status: 'invited' | 'joined' | 'declined' | 'left'; joinedAt: string | null }
type Call = { id: string; conversationId: string; callerId: string; transport: 'mesh' | 'room'; status: 'ringing' | 'active' | 'ended'; createdAt: string; startedAt: string | null; endedAt: string | null; endReason: string | null; participants: CallPerson[] }
type Config = { transport: 'mesh'; iceServers: RTCIceServer[]; relayAvailable: boolean } | { transport: 'room'; url: string; token: string }
type Signal = { id: number; call_id: string; sender_id: string; payload: { type: 'offer' | 'answer' | 'candidate'; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }
type Session = { key: string; stream: MediaStream; room?: Room; peers: Map<string, RTCPeerConnection>; audios: Map<string, HTMLAudioElement>; lastSignal: number; closed: boolean; ensurePeer?: (id: string) => RTCPeerConnection; signalChannel?: ReturnType<ReturnType<typeof createClient>['channel']>; signalTimer?: number }

export type GoChatAudioCallHandle = { start: (chat: AudioCallChat) => void }

const callError = (error: unknown) => error instanceof Error ? error.message : 'The call could not be started.'
const durationLabel = (startedAt: string | null, tick: number) => {
  if (!startedAt) return 'Ringing…'
  const seconds = Math.max(0, Math.floor((tick - Date.parse(startedAt)) / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
const isCapacityFailure = (message: string) => /quota|allowance|participant.minutes|resource_exhausted/i.test(message)
const nextMonthlyReset = () => {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
}

export const GoChatAudioCalls = forwardRef<GoChatAudioCallHandle, { me: { id: string }; chats: AudioCallChat[] }>(function GoChatAudioCalls({ me, chats }, ref) {
  const client = useMemo(() => createClient(), [])
  const [calls, setCalls] = useState<Call[]>([])
  const [callId, setCallId] = useState<string | null>(null)
  const [groupDraft, setGroupDraft] = useState<AudioCallChat | null>(null)
  const [selectedInvitees, setSelectedInvitees] = useState<string[]>([])
  const [addPeople, setAddPeople] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [minimized, setMinimized] = useState(false)
  const [muted, setMuted] = useState(false)
  const [speakerMuted, setSpeakerMuted] = useState(false)
  const [deviceMenu, setDeviceMenu] = useState(false)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [microphoneId, setMicrophoneId] = useState<string>('')
  const [speakerId, setSpeakerId] = useState<string>('')
  const [tick, setTick] = useState(Date.now())
  const [connection, setConnection] = useState('')
  const [retryNonce, setRetryNonce] = useState(0)
  const [peerStates, setPeerStates] = useState<Record<string, string>>({})
  const session = useRef<Session | null>(null)
  const starting = useRef(false)
  const releaseTabLock = useRef<(() => void) | null>(null)
  const callIdRef = useRef(callId)
  callIdRef.current = callId
  const call = calls.find(item => item.id === callId) ?? calls.find(item => item.status !== 'ended' && item.participants.some(person => person.id === me.id && ['invited', 'joined'].includes(person.status))) ?? null
  const myStatus = call?.participants.find(person => person.id === me.id)?.status
  const chat = chats.find(item => item.id === call?.conversationId)
  const currentCallId = call?.id
  const currentCallStatus = call?.status

  useEffect(() => {
    if (currentCallStatus !== 'ended' && myStatus === 'joined' && callId !== currentCallId) setCallId(currentCallId ?? null)
  }, [currentCallId, currentCallStatus, myStatus, callId])

  const refresh = useCallback(async () => {
    const { data, error: failure } = await client.rpc('chat_call_snapshot')
    if (!failure) setCalls((data ?? []) as Call[])
  }, [client])

  useEffect(() => {
    void refresh()
    const channel = client.channel(`gochat-calls-${me.id}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_events', filter: `profile_id=eq.${me.id}` }, payload => {
        if ((payload.new as { event_kind?: string }).event_kind === 'call') void refresh()
      })
      .subscribe(() => void refresh())
    const poll = window.setInterval(() => {
      if (callIdRef.current) void client.rpc('chat_call_heartbeat', { p_call_id: callIdRef.current })
      void client.rpc('chat_call_expire')
      void refresh()
    }, 10000)
    const visibility = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('online', visibility)
    document.addEventListener('visibilitychange', visibility)
    return () => { window.clearInterval(poll); window.removeEventListener('online', visibility); document.removeEventListener('visibilitychange', visibility); void client.removeChannel(channel) }
  }, [client, me.id, refresh])

  useEffect(() => {
    if (!call || call.status === 'ended') return
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [call?.id, call?.status])

  const begin = useCallback(async (target: AudioCallChat, invitees: string[]) => {
    if (starting.current) return
    if (!invitees.length) { setError('Choose someone to call.'); return }
    starting.current = true
    setBusy(true); setError(null)
    try {
      const transport = target.kind === 'direct' ? 'mesh' : 'room'
      const result = await client.rpc('chat_call_start', { p_conversation_id: target.id, p_invitees: invitees, p_transport: transport })
      if (result.error) { setError(result.error.message); return }
      setGroupDraft(null); setCallId(result.data as string); setMinimized(false); void refresh()
    } catch (failure) {
      setError(callError(failure))
    } finally { starting.current = false; setBusy(false) }
  }, [client, refresh])

  const start = useCallback((target: AudioCallChat) => {
    setError(null)
    if (calls.some(item => item.status !== 'ended' && item.participants.some(person => person.id === me.id && ['invited', 'joined'].includes(person.status)))) {
      setCallId(calls.find(item => item.status !== 'ended' && item.participants.some(person => person.id === me.id && ['invited', 'joined'].includes(person.status)))?.id ?? null)
      setMinimized(false)
      return
    }
    if (target.kind === 'group') { setGroupDraft(target); setSelectedInvitees(target.members.filter(person => person.id !== me.id).slice(0, 31).map(person => person.id)); return }
    const other = target.members.find(person => person.id !== me.id)
    if (other) void begin(target, [other.id])
  }, [begin, calls, me.id])
  useImperativeHandle(ref, () => ({ start }), [start])

  async function act(action: 'join' | 'decline' | 'leave' | 'end') {
    if (!call || busy) return
    setBusy(true); setError(null)
    const result = await client.rpc('chat_call_act', { p_call_id: call.id, p_action: action })
    setBusy(false)
    if (result.error) { setError(result.error.message); return }
    if (action === 'join') { setCallId(call.id); setMinimized(false) }
    if (action !== 'join') { closeSession(); setCallId(null) }
    void refresh()
  }

  const closeSession = useCallback(() => {
    const current = session.current
    if (!current) { releaseTabLock.current?.(); releaseTabLock.current = null; return }
    current.closed = true
    current.stream.getTracks().forEach(track => track.stop())
    current.peers.forEach(peer => peer.close())
    current.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
    if (current.signalTimer) window.clearInterval(current.signalTimer)
    if (current.room) void current.room.disconnect()
    if (current.signalChannel) void client.removeChannel(current.signalChannel)
    session.current = null
    releaseTabLock.current?.()
    releaseTabLock.current = null
    setConnection('')
    setPeerStates({})
  }, [client])

  useEffect(() => {
    if (!call || myStatus !== 'joined' || call.status === 'ended') { closeSession(); return }
    const key = `${call.id}:${call.transport}`
    if (session.current?.key === key) return
    closeSession()
    let cancelled = false
    void (async () => {
      try {
        if (navigator.locks) {
          const acquired = await new Promise<boolean>(resolve => {
            void navigator.locks.request(`gochat-audio-${me.id}`, { ifAvailable: true }, async lock => {
              if (!lock) { resolve(false); return }
              await new Promise<void>(release => { releaseTabLock.current = release; resolve(true) })
            })
          })
          if (!acquired) throw new Error('This call is already open in another tab. Return to that tab to continue.')
        }
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot access a microphone.')
        setConnection('Connecting…')
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); releaseTabLock.current?.(); releaseTabLock.current = null; return }
        void navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => undefined)
        const current: Session = { key, stream, peers: new Map(), audios: new Map(), lastSignal: 0, closed: false }
        session.current = current
        const response = await fetch('/api/gochat/calls/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callId: call.id }) })
        const config = await response.json() as Config & { error?: string }
        if (!response.ok) throw new Error(config.error || 'Call service unavailable.')
        if (current.closed) return
        if (config.transport === 'room') {
          const room = new Room({ adaptiveStream: true, reconnectPolicy: undefined })
          current.room = room
          room.on(RoomEvent.TrackSubscribed, track => {
            if (track.kind !== 'audio') return
            const element = track.attach() as HTMLAudioElement
            element.autoplay = true
            element.muted = speakerMuted
            if (speakerId && 'setSinkId' in element) void element.setSinkId(speakerId).catch(() => undefined)
            current.audios.set(track.mediaStreamTrack.id, element)
          })
          room.on(RoomEvent.TrackUnsubscribed, track => {
            const element = current.audios.get(track.mediaStreamTrack.id)
            if (element) { track.detach(element); current.audios.delete(track.mediaStreamTrack.id) }
          })
          room.on(RoomEvent.Reconnecting, () => setConnection('Reconnecting…'))
          room.on(RoomEvent.Reconnected, () => setConnection(''))
          room.on(RoomEvent.Disconnected, () => { if (!current.closed) setConnection('Connection lost. Rejoin the call.') })
          try {
            await room.connect(config.url, config.token, { autoSubscribe: true })
            if (current.closed) return
            await room.localParticipant.publishTrack(stream.getAudioTracks()[0], { name: 'microphone' })
            setConnection('')
          } catch (failure) {
            const message = callError(failure)
            if (isCapacityFailure(message)) {
              const fallback = await client.rpc('chat_call_fallback', { p_call_id: call.id })
              if (fallback.error) throw fallback.error
              const reset = ` The group service allowance resets ${nextMonthlyReset()}.`
              setError(fallback.data === 'ended' ? `This call ended because direct calling supports up to six people. Everyone was notified.${reset}` : `The call is switching to a smaller direct connection.${reset}`)
              void refresh()
            } else throw failure
          }
        } else {
          const send = async (to: string, payload: Signal['payload']) => {
            const result = await client.rpc('chat_call_signal', { p_call_id: call.id, p_recipient_id: to, p_payload: payload })
            if (result.error) setConnection('Connection interrupted. Retrying…')
          }
          const queued = new Map<string, RTCIceCandidateInit[]>()
          const ensure = (personId: string) => {
            let peer = current.peers.get(personId)
            if (peer) return peer
            peer = new RTCPeerConnection({ iceServers: config.iceServers, bundlePolicy: 'max-bundle' })
            current.peers.set(personId, peer)
            stream.getTracks().forEach(track => peer!.addTrack(track, stream))
            peer.onicecandidate = event => { if (event.candidate) void send(personId, { type: 'candidate', candidate: event.candidate.toJSON() }) }
            peer.ontrack = event => {
              let audio = current.audios.get(personId)
              if (!audio) { audio = new Audio(); audio.autoplay = true; current.audios.set(personId, audio) }
              audio.srcObject = event.streams[0] ?? new MediaStream([event.track])
              audio.muted = speakerMuted
              if (speakerId && 'setSinkId' in audio) void audio.setSinkId(speakerId).catch(() => undefined)
              void audio.play().catch(() => setConnection('Click the call window to enable audio.'))
            }
            peer.onconnectionstatechange = () => {
              setPeerStates(previous => ({ ...previous, [personId]: peer!.connectionState }))
              if (peer!.connectionState === 'failed') {
                if (!config.relayAvailable) setError('A direct connection could not be made across these networks. Relay calling is unavailable right now.')
                peer!.restartIce()
                if (me.id < personId) void (async () => {
                  const offer = await peer!.createOffer({ iceRestart: true })
                  await peer!.setLocalDescription(offer)
                  await send(personId, { type: 'offer', sdp: offer })
                })()
              }
            }
            if (me.id < personId) void (async () => {
              const offer = await peer!.createOffer()
              await peer!.setLocalDescription(offer)
              await send(personId, { type: 'offer', sdp: offer })
            })().catch(() => setConnection('Connection interrupted. Retrying…'))
            return peer
          }
          current.ensurePeer = ensure
          for (const person of call.participants) if (person.id !== me.id && person.status === 'joined') ensure(person.id)
          const receive = async (signal: Signal) => {
            if (signal.call_id !== call.id || signal.sender_id === me.id || current.closed) return
            const peer = ensure(signal.sender_id)
            if (signal.payload.type === 'candidate' && signal.payload.candidate) {
              if (!peer.remoteDescription) queued.set(signal.sender_id, [...(queued.get(signal.sender_id) ?? []), signal.payload.candidate])
              else await peer.addIceCandidate(signal.payload.candidate).catch(() => undefined)
              return
            }
            if (!signal.payload.sdp) return
            await peer.setRemoteDescription(signal.payload.sdp)
            for (const candidate of queued.get(signal.sender_id) ?? []) await peer.addIceCandidate(candidate).catch(() => undefined)
            queued.delete(signal.sender_id)
            if (signal.payload.type === 'offer') {
              const answer = await peer.createAnswer()
              await peer.setLocalDescription(answer)
              await send(signal.sender_id, { type: 'answer', sdp: answer })
            }
          }
          let reading = false
          const fetchSignals = async () => {
            if (reading || current.closed) return
            reading = true
            try {
              const result = await client.from('chat_call_signals').select('id,call_id,sender_id,payload').eq('recipient_id', me.id).eq('call_id', call.id).gt('id', current.lastSignal).order('id').limit(100)
              if (result.error || current.closed) return
              for (const signal of (result.data ?? []) as Signal[]) {
                current.lastSignal = Math.max(current.lastSignal, signal.id)
                await receive(signal).catch(() => setConnection('Connection interrupted. Retrying…'))
              }
            } finally { reading = false }
          }
          const channel = client.channel(`gochat-call-signals-${call.id}-${me.id}-${crypto.randomUUID()}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_call_signals', filter: `recipient_id=eq.${me.id}` }, () => void fetchSignals())
            .subscribe(() => void fetchSignals())
          current.signalChannel = channel
          current.signalTimer = window.setInterval(() => void fetchSignals(), 3000)
          await fetchSignals()
          setConnection('')
        }
      } catch (failure) {
        if (cancelled) return
        closeSession()
        setError(callError(failure))
        setConnection('Unable to connect')
      }
    })()
    return () => { cancelled = true }
  // Connection lifecycle is keyed to the server call and transport. Participant updates are handled below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.id, call?.transport, call?.status, myStatus, retryNonce])

  useEffect(() => () => closeSession(), [closeSession])

  useEffect(() => {
    if (!call || call.transport !== 'mesh' || myStatus !== 'joined' || session.current?.key !== `${call.id}:mesh`) return
    const current = session.current
    for (const person of call.participants) if (person.id !== me.id && person.status === 'joined') current.ensurePeer?.(person.id)
  }, [call, client, me.id, myStatus, speakerMuted])

  useEffect(() => {
    if (!call || call.status !== 'ended') return
    if (callIdRef.current === call.id) {
      closeSession()
      setCallId(null)
      if (call.endReason === 'small_call_limit') setError('The call ended because direct calling supports up to six people. Everyone was notified.')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.id, call?.status, call?.endReason])

  useEffect(() => { session.current?.stream.getAudioTracks().forEach(track => { track.enabled = !muted }) }, [muted])
  useEffect(() => { session.current?.audios.forEach(audio => { audio.muted = speakerMuted }) }, [speakerMuted])
  useEffect(() => { if (speakerId) session.current?.audios.forEach(audio => { if ('setSinkId' in audio) void audio.setSinkId(speakerId).catch(() => undefined) }) }, [speakerId])

  async function changeMicrophone(id: string) {
    setMicrophoneId(id)
    setDeviceMenu(false)
    const current = session.current
    if (!current) return
    try {
      const next = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      const track = next.getAudioTracks()[0]
      track.enabled = !muted
      const previous = current.stream.getAudioTracks()[0]
      for (const peer of current.peers.values()) {
        const sender = peer.getSenders().find(item => item.track?.kind === 'audio')
        if (sender) await sender.replaceTrack(track)
      }
      if (current.room) {
        await current.room.localParticipant.unpublishTrack(previous)
        await current.room.localParticipant.publishTrack(track, { name: 'microphone' })
      }
      current.stream.removeTrack(previous)
      current.stream.addTrack(track)
      previous.stop()
      void navigator.mediaDevices.enumerateDevices().then(setDevices)
    } catch { setError('The selected microphone is unavailable. Check its permission or choose another device.') }
  }

  const name = chat?.kind === 'group' ? chat.title : call?.participants.find(person => person.id !== me.id)?.name ?? 'Voice call'
  const joined = call?.participants.filter(person => person.status === 'joined') ?? []
  const available = chat?.members.filter(person => person.id !== me.id && !call?.participants.some(invited => invited.id === person.id && ['joined', 'invited'].includes(invited.status))) ?? []

  if (typeof document === 'undefined') return null
  return createPortal(<>
    {groupDraft && <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/55 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Start group voice call" className="w-full max-w-md rounded-2xl bg-white p-6 text-[#182126] shadow-2xl">
        <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Start voice call</h2><button aria-label="Close" onClick={() => setGroupDraft(null)}><X/></button></div>
        <p className="mt-1 text-sm text-[#66726c]">Choose members from {groupDraft.title}. Up to 32 people can join a group call.</p>
        <div className="mt-4 max-h-72 overflow-y-auto">{groupDraft.members.filter(person => person.id !== me.id).map(person => <label key={person.id} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-[#f4f6f4]"><input type="checkbox" checked={selectedInvitees.includes(person.id)} onChange={event => setSelectedInvitees(current => event.target.checked ? [...current, person.id].slice(0, 31) : current.filter(id => id !== person.id))}/><span>{person.name}</span></label>)}</div>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button disabled={busy || !selectedInvitees.length} onClick={() => void begin(groupDraft, selectedInvitees)} className="mt-4 w-full rounded-full bg-[#1daa61] px-4 py-3 font-medium text-white disabled:opacity-50">Call {selectedInvitees.length} {selectedInvitees.length === 1 ? 'person' : 'people'}</button>
      </div>
    </div>}
    {call && call.status !== 'ended' && (myStatus === 'invited' || myStatus === 'joined') && <div className={`fixed z-[140] bg-[#0b1419] text-white shadow-2xl ${minimized ? 'bottom-5 right-5 w-80 rounded-2xl p-4' : 'inset-0 flex flex-col p-[10px]'}`} role="dialog" aria-label="Voice call" aria-modal={!minimized}>
      <div className="flex items-center justify-between gap-3 px-2 py-2 text-sm"><span className="flex items-center gap-2"><Phone size={18} className="text-[#27c27d]"/> GoChat voice call</span><span className="text-[#b4bdc0]">Encrypted audio</span><button aria-label={minimized ? 'Expand call' : 'Minimize call'} onClick={() => setMinimized(value => !value)}>{minimized ? <Maximize2 size={18}/> : <Minimize2 size={18}/>}</button></div>
      {!minimized && <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center rounded-xl bg-[#11191d] text-center">
        <div className="flex flex-wrap justify-center gap-4">{(chat?.kind === 'group' ? joined : call.participants.filter(person => person.id !== me.id)).map(person => <div key={person.id} className="flex w-36 flex-col items-center gap-2"><div className="flex size-[112px] items-center justify-center overflow-hidden rounded-full bg-[#344149] text-4xl">{person.avatar ? <Image src={person.avatar} alt="" width={112} height={112} unoptimized className="size-full object-cover"/> : person.name.charAt(0).toUpperCase()}</div><span className="w-full truncate">{person.id === me.id ? 'You' : person.name}</span><span className="text-xs text-[#aeb8bd]">{peerStates[person.id] === 'failed' ? 'Reconnecting…' : person.status === 'invited' ? 'Ringing…' : peerStates[person.id] === 'connected' ? 'Connected' : ''}</span></div>)}</div>
        <h2 className="mt-6 text-2xl">{name}</h2><p className="mt-3 text-[#b4bdc0]">{myStatus === 'invited' ? 'Incoming voice call' : durationLabel(call.startedAt, tick)}</p>
        {connection && <p role="status" className="mt-4 text-sm text-[#f4ca75]">{connection}</p>}
        {(connection.startsWith('Connection lost') || connection === 'Unable to connect') && <button className="mt-3 rounded-full bg-[#273239] px-5 py-2 text-sm" onClick={() => setRetryNonce(value => value + 1)}>Reconnect</button>}
        {error && <p role="alert" className="mt-4 max-w-lg px-4 text-sm text-[#ffadad]">{error}</p>}
        {addPeople && <aside className="absolute inset-y-0 right-0 w-[min(380px,100%)] overflow-y-auto border-l border-white/10 bg-[#11191d] p-5 text-left"><div className="flex justify-between"><h3 className="text-xl">Add people</h3><button aria-label="Close add people" onClick={() => setAddPeople(false)}><X/></button></div><p className="mt-3 text-sm text-[#b4bdc0]">{joined.length}/{call.transport === 'mesh' ? 6 : 32} in call</p>{available.map(person => <button key={person.id} className="mt-2 flex w-full items-center gap-3 rounded-lg p-3 text-left hover:bg-white/10" onClick={async () => { const result = await client.rpc('chat_call_invite', { p_call_id: call.id, p_profile_id: person.id }); if (result.error) setError(result.error.message); else void refresh() }}><span className="flex size-9 items-center justify-center rounded-full bg-[#344149]">{person.name.charAt(0)}</span>{person.name}</button>)}{!available.length && <p className="mt-6 text-sm text-[#b4bdc0]">No other group members available.</p>}</aside>}
      </div>}
      <div className="flex items-center justify-center gap-3 py-3">
        {myStatus === 'invited' ? <><button disabled={busy} onClick={() => void act('decline')} className="rounded-full bg-[#d93935] px-6 py-3">Decline</button><button disabled={busy} onClick={() => void act('join')} className="rounded-full bg-[#1daa61] px-6 py-3">Accept</button></> : <>
          <button title={muted ? 'Unmute microphone' : 'Mute microphone'} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} onClick={() => setMuted(value => !value)} className="rounded-full bg-[#273239] p-3">{muted ? <MicOff/> : <Mic/>}</button>
          <button title={speakerMuted ? 'Enable speaker' : 'Mute speaker'} aria-label={speakerMuted ? 'Enable speaker' : 'Mute speaker'} onClick={() => setSpeakerMuted(value => !value)} className="rounded-full bg-[#273239] p-3">{speakerMuted ? <VolumeX/> : <Volume2/>}</button>
          <div className="relative"><button title="Audio devices" aria-label="Audio devices" onClick={() => setDeviceMenu(value => !value)} className="rounded-full bg-[#273239] p-3"><ChevronDown/></button>{deviceMenu && <div className="absolute bottom-full left-0 z-20 mb-3 max-h-72 w-72 overflow-y-auto rounded-xl border border-white/15 bg-[#222d33] p-3 text-left shadow-xl"><p className="mb-2 text-xs text-[#b4bdc0]">Microphone</p>{devices.filter(device => device.kind === 'audioinput').map((device, index) => <button key={device.deviceId || index} onClick={() => void changeMicrophone(device.deviceId)} className={`block w-full truncate rounded-lg px-2 py-2 text-left text-sm hover:bg-white/10 ${microphoneId === device.deviceId ? 'bg-white/10' : ''}`}>{device.label || `Microphone ${index + 1}`}</button>)}<p className="mb-2 mt-3 text-xs text-[#b4bdc0]">Speaker</p>{devices.filter(device => device.kind === 'audiooutput').map((device, index) => <button key={device.deviceId || index} onClick={() => { setSpeakerId(device.deviceId); setDeviceMenu(false) }} className={`block w-full truncate rounded-lg px-2 py-2 text-left text-sm hover:bg-white/10 ${speakerId === device.deviceId ? 'bg-white/10' : ''}`}>{device.label || `Speaker ${index + 1}`}</button>)}</div>}</div>
          {chat?.kind === 'group' && <button title="Add people" aria-label="Add people" onClick={() => setAddPeople(value => !value)} className="rounded-full bg-[#273239] p-3"><UserPlus/></button>}
          <button title="Leave call" aria-label="Leave call" disabled={busy} onClick={() => void act('leave')} className="ml-auto rounded-full bg-[#d93935] px-7 py-3"><PhoneOff/></button>
        </>}
      </div>
    </div>}
    {!call && error && !groupDraft && <div role="alert" className="fixed bottom-5 right-5 z-[150] max-w-sm rounded-xl bg-[#263238] px-4 py-3 text-sm text-white shadow-xl">{error}<button aria-label="Dismiss" onClick={() => setError(null)} className="ml-3 align-middle"><X size={16}/></button></div>}
  </>, document.body)
})
