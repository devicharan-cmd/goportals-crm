'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { ChevronDown, Mic, MicOff, UserPlus, X, Lock, Smile, MessageSquare, Check, Phone, Hand, ScreenShare, ScreenShareOff } from 'lucide-react'
import goChatGlobe from '@/app/icon.png'
import { Room, RoomEvent, Track, type RemoteVideoTrack } from 'livekit-client'
import { MeshScreenShare, screenPublishOptions, SCREEN_FRAME_RATE, type ScreenSignal } from '@/lib/gochat/mesh-screen-share'
import { createClient } from '@/lib/supabase/client'
import { meetRequest } from './GoChatMeetMenu'
import { GOCHAT_ROOM_LIMIT, initialCallTransport, roomHandoffReady } from '@/lib/gochat/call-handoff'

export type AudioCallChat = { id: string; kind: 'direct' | 'group'; title: string; members: { id: string; name: string; avatar: string | null }[] }
type CallPerson = { id: string; name: string; avatar: string | null; status: 'invited' | 'joined' | 'declined' | 'left'; joinedAt: string | null }
type ParticipantNotice = { key: number; name: string; action: 'joined' | 'left' }
type ParticipantEvent = { id: string; profileId: string; name: string; action: 'joined' | 'left'; playJoinSound: boolean }

function ParticipantNoticeItem({ notice, dismiss }: { notice: ParticipantNotice; dismiss: (key: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(notice.key), 4000)
    return () => window.clearTimeout(timer)
  }, [notice.key, dismiss])
  return <div className="max-w-full rounded-full bg-[#273239] px-4 py-2 text-center text-sm text-[#f1f4f5] shadow-lg">
    {notice.name} {notice.action} the call
  </div>
}
type RaisedHand = { id: string; raisedAt: string }
type Call = { id: string; conversationId: string; kind?: 'direct' | 'group'; title?: string | null; callerId: string; transport: 'mesh' | 'room'; mediaType: 'voice' | 'video'; status: 'ringing' | 'active' | 'ended'; createdAt: string; expiresAt?: string; serverNow?: string; localExpiry?: number; startedAt: string | null; endedAt: string | null; endReason: string | null; participants: CallPerson[] }
type Config = { transport: 'mesh'; iceServers: RTCIceServer[] } | { transport: 'room'; url: string; token: string }
type Signal = { id: number; call_id: string; sender_id: string; payload: { type: 'offer' | 'answer' | 'candidate'; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } | ScreenSignal }
type Session = { key: string; stream: MediaStream; room?: Room; screen?: MeshScreenShare; peers: Map<string, RTCPeerConnection>; audios: Map<string, HTMLAudioElement>; lastSignal: number; closed: boolean; ensurePeer?: (id: string) => RTCPeerConnection; signalChannel?: ReturnType<ReturnType<typeof createClient>['channel']>; signalTimer?: number }
type RoomHandoff = { generation: string; room: Room; audios: Map<string, HTMLAudioElement>; audioPeers: Set<string>; videos: Map<string, MediaStream>; screens: Map<string, MediaStream>; screenTracks: Map<string, RemoteVideoTrack>; published: boolean; promoted: boolean; closed: boolean }

export type GoChatAudioCallHandle = { start: (chat: AudioCallChat, mediaType?: 'voice' | 'video') => void }

function CallVideo({ stream, muted = false, contain = false, remoteTrack }: { stream: MediaStream; muted?: boolean; contain?: boolean; remoteTrack?: RemoteVideoTrack }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (remoteTrack) remoteTrack.attach(element)
    else element.srcObject = stream
    void element.play().catch(() => undefined)
    return () => { if (remoteTrack) remoteTrack.detach(element); else element.srcObject = null }
  }, [stream, remoteTrack])
  return <video ref={ref} autoPlay playsInline muted={muted} className={`h-full w-full rounded-xl ${contain ? 'object-contain' : 'object-cover'}`}/>
}

const callError = (error: unknown) => error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : 'The call could not be started.'
const microphoneError = (error: unknown) => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return 'Microphone access requires HTTPS or localhost.'
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone access is blocked. Allow microphone access in your browser’s site settings, then try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Connect or enable a microphone, then try again.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone could not be opened. Check your device and browser permissions, then try again.'
  return 'The microphone could not be started. Check your browser and microphone settings, then try again.'
}
const captureMicrophone = () => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('Microphone access requires a secure browser connection.'))
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false
  })
}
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

const callEmojis = ['👍', '❤️', '😂', '😮', '😢', '🙏']
function HangUpIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 6C7.9 6 4.2 7.4 1.5 9.6c-.4.3-.6.8-.5 1.3l1.1 2.9c.2.5.7.8 1.2.6l3.3-1.1c.4-.1.7-.4.7-.8V9.7a15.4 15.4 0 0 1 9.4 0v2.8c0 .4.3.7.7.8l3.3 1.1c.5.2 1-.1 1.2-.6l1.1-2.9c.2-.5-.1-1-.5-1.3C19.8 7.4 16.1 6 12 6Z"/></svg>
}

// Keep one audio context unlocked by a user gesture for call alerts.
function useCallRingtone(mode: 'incoming' | 'outgoing' | null, muted: boolean, popup: Window | null, call: Call | null, calls: Call[], meId: string) {
  const context = useRef<AudioContext | null>(null)
  const buffers = useRef(new Map<string, AudioBuffer>())
  const previousCall = useRef<{ id: string; accepted: boolean; caller: boolean } | null>(null)
  const playedEnd = useRef<string | null>(null)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const loadTone = useCallback(async (audio: AudioContext, name: string) => {
    const cached = buffers.current.get(name)
    if (cached) return cached
    const response = await fetch(`/sounds/gochat/${name}.wav`)
    if (!response.ok) throw new Error('Call sound unavailable')
    const buffer = await audio.decodeAudioData(await response.arrayBuffer())
    buffers.current.set(name, buffer)
    return buffer
  }, [])
  const playEnd = useCallback((id: string) => {
    if (playedEnd.current === id) return
    playedEnd.current = id
    if (previousCall.current?.id === id) previousCall.current = null
    if (mutedRef.current) return
    let audio: AudioContext
    try {
      audio = context.current ?? new AudioContext()
      context.current = audio
      if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
    } catch { return }
    void loadTone(audio, 'hangup').then(buffer => {
      if (audio.state !== 'running') return
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(audio.destination)
      source.onended = () => source.disconnect()
      source.start()
    }).catch(() => undefined)
  }, [loadTone])
  useEffect(() => {
    if (call && call.status !== 'ended') {
      const mine = call.participants.find(person => person.id === meId)
      if (mine?.status === 'joined' || mine?.status === 'invited') {
        const prior = previousCall.current
        previousCall.current = {
          id: call.id,
          accepted: mine.status === 'joined' && !!call.startedAt || (prior?.id === call.id && prior.accepted) || false,
          caller: call.callerId === meId,
        }
      }
    }
    const prior = previousCall.current
    if (!prior) return
    const ended = calls.find(item => item.id === prior.id && item.status === 'ended')
    if (!ended) return
    previousCall.current = null
    if (prior.accepted || (prior.caller && ended.endReason === 'declined')) playEnd(prior.id)
  }, [call, calls, meId, playEnd])
  useEffect(() => {
    const unlock = () => {
      try {
        const audio = context.current ?? new AudioContext()
        context.current = audio
        if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
      } catch { /* Audio alerts may be unavailable in this browser. */ }
    }
    const documents = [document, ...(popup && !popup.closed ? [popup.document] : [])]
    documents.forEach(doc => {
      doc.addEventListener('pointerdown', unlock, true)
      doc.addEventListener('pointerup', unlock, true)
      doc.addEventListener('keydown', unlock, true)
    })
    return () => documents.forEach(doc => {
      doc.removeEventListener('pointerdown', unlock, true)
      doc.removeEventListener('pointerup', unlock, true)
      doc.removeEventListener('keydown', unlock, true)
    })
  }, [popup])
  useEffect(() => () => {
    if (context.current) void context.current.close().catch(() => undefined)
    context.current = null
  }, [])
  useEffect(() => {
    if (!mode || muted) return
    let audio: AudioContext
    try {
      audio = context.current ?? new AudioContext()
      context.current = audio
      if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
    } catch { return }
    if (mode === 'outgoing') {
      const playing = new Set<OscillatorNode>()
      const ring = () => {
        if (audio.state !== 'running') return
        const now = audio.currentTime
        const gain = audio.createGain()
        gain.gain.setValueAtTime(0, now)
        gain.gain.linearRampToValueAtTime(0.045, now + 0.025)
        gain.gain.setValueAtTime(0.045, now + 0.85 - 0.04)
        gain.gain.linearRampToValueAtTime(0, now + 0.85)
        gain.connect(audio.destination)
        let remaining = 2
        for (const frequency of [440, 480]) {
          const tone = audio.createOscillator()
          tone.frequency.value = frequency
          tone.connect(gain)
          playing.add(tone)
          tone.onended = () => { playing.delete(tone); tone.disconnect(); if (--remaining === 0) gain.disconnect() }
          tone.start(now)
          tone.stop(now + 0.85)
        }
      }
      let timer: number | undefined
      const start = () => {
        if (audio.state !== 'running' || timer !== undefined) return
        ring()
        timer = window.setInterval(ring, 3000)
      }
      audio.addEventListener('statechange', start)
      start()
      return () => {
        audio.removeEventListener('statechange', start)
        if (timer !== undefined) window.clearInterval(timer)
        playing.forEach(tone => { try { tone.stop(); tone.disconnect() } catch { /* Already stopped. */ } })
      }
    }
    let source: AudioBufferSourceNode | undefined
    let stopped = false
    let buffer: AudioBuffer | undefined
    const start = () => {
      if (stopped || source || !buffer || audio.state !== 'running') return
      source = audio.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(audio.destination)
      source.start()
    }
    audio.addEventListener('statechange', start)
    void loadTone(audio, mode).then(loaded => {
      buffer = loaded
      start()
    }).catch(() => undefined)
    return () => {
      stopped = true
      audio.removeEventListener('statechange', start)
      try { source?.stop() } catch { /* Already stopped. */ }
      source?.disconnect()
    }
  }, [mode, muted, loadTone])
  return playEnd
}
export const GoChatAudioCalls = forwardRef<GoChatAudioCallHandle, { me: { id: string }; openChat: (id: string) => void }>(function GoChatAudioCalls({ me, openChat }, ref) {
  const client = useMemo(() => createClient(), [])
  const [calls, setCalls] = useState<Call[]>([])
  const [callId, setCallId] = useState<string | null>(null)
  const [ownedCallId, setOwnedCallId] = useState<string | null>(null)
  const rememberCall = useCallback((id: string | null) => {
    setOwnedCallId(id)
    try {
      const key = `gochat-call-owner:${me.id}`
      if (id) sessionStorage.setItem(key, id)
      else sessionStorage.removeItem(key)
    } catch { /* Storage may be unavailable. */ }
  }, [me.id])
  useEffect(() => {
    try { setOwnedCallId(sessionStorage.getItem(`gochat-call-owner:${me.id}`)) } catch { /* Storage unavailable. */ }
  }, [me.id])
  const [expiredRingingId, setExpiredRingingId] = useState<string | null>(null)
  const [groupDraft, setGroupDraft] = useState<AudioCallChat | null>(null)
  const [draftMedia, setDraftMedia] = useState<'voice' | 'video'>('voice')
  const [screenStreams, setScreenStreams] = useState<Record<string, MediaStream>>({})
  const screenTracks = useRef(new Map<string, RemoteVideoTrack>())
  const screenCapture = useRef<MediaStream | null>(null)
  const screenLease = useRef<{ callId: string; sessionId: string } | null>(null)
  const screenRenewedAt = useRef(0)
  const [screenOwner, setScreenOwner] = useState<string | null>(null)
  const [sharingScreen, setSharingScreen] = useState(false)
  const [screenBusy, setScreenBusy] = useState(false)
  const updateScreen = useCallback((id: string, stream: MediaStream | null) => {
    if (stream) setScreenOwner(id)
    else setScreenOwner(owner => owner === id ? null : owner)
    setScreenStreams(previous => {
      const next = { ...previous }
      if (stream) next[id] = stream
      else delete next[id]
      return next
    })
  }, [])
  const releaseScreenLease = useCallback(() => {
    const lease = screenLease.current
    screenLease.current = null
    if (lease) void client.rpc('chat_call_screen_share', { p_call_id: lease.callId, p_action: 'release', p_session_id: lease.sessionId })
    setScreenOwner(owner => owner === me.id ? null : owner)
  }, [client, me.id])
  const [selectedInvitees, setSelectedInvitees] = useState<string[]>([])
  const [addPeople, setAddPeople] = useState(false)
  const [callPopup, setCallPopup] = useState<Window | null>(null)
  const [callHidden, setCallHidden] = useState(false)
  const popupRef = useRef<Window | null>(null)
  const hideOnPopupClose = useRef(true)
  const [peopleSearch, setPeopleSearch] = useState('')
  const [peopleSelection, setPeopleSelection] = useState<string[]>([])
  const [callContacts, setCallContacts] = useState<{ id: string; name: string; avatar: string | null }[]>([])
  const [contactsLoading, setContactsLoading] = useState(false)
  const [contactsError, setContactsError] = useState('')
  const [reactionPicker, setReactionPicker] = useState(false)
  const reactionPickerRef = useRef<HTMLDivElement>(null)
  const [reaction, setReaction] = useState('')
  const [raisedHands, setRaisedHands] = useState<RaisedHand[]>([])
  const [handsPanel, setHandsPanel] = useState(false)
  const [handBusy, setHandBusy] = useState(false)
  const handSoundMuted = useRef(false)
  const reactionTimer = useRef<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [callPosition, setCallPosition] = useState<{ x: number; y: number } | null>(null)
  const callWindowRef = useRef<HTMLDivElement>(null)
  const dragOffset = useRef<{ x: number; y: number } | null>(null)
  const [muted, setMuted] = useState(false)
  const [speakerMuted, setSpeakerMuted] = useState(false)
  handSoundMuted.current = speakerMuted
  const [deviceMenu, setDeviceMenu] = useState(false)
  const [deviceTab, setDeviceTab] = useState<'audioinput' | 'audiooutput'>('audioinput')
  const deviceMenuRef = useRef<HTMLDivElement>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [microphoneId, setMicrophoneId] = useState<string>('')
  const [speakerId, setSpeakerId] = useState<string>('')
  const [tick, setTick] = useState(Date.now())
  const [connection, setConnection] = useState('')
  const [retryNonce, setRetryNonce] = useState(0)
  const automaticRetries = useRef(0)
  const [peerStates, setPeerStates] = useState<Record<string, string>>({})
  const session = useRef<Session | null>(null)
  const handoff = useRef<RoomHandoff | null>(null)
  const pendingMicrophone = useRef<MediaStream | null>(null)
  const starting = useRef(false)
  const meetWindow = useRef<Window | null>(null)
  const releaseTabLock = useRef<(() => void) | null>(null)
  const callIdRef = useRef(callId)
  const snapshotRequest = useRef(0)
  callIdRef.current = callId
  const visibleCall = (item: Call) => item.status !== 'ringing' || item.id !== expiredRingingId
  const call = calls.find(item => item.id === callId && visibleCall(item)) ?? calls.find(item => visibleCall(item) && item.status !== 'ended' && item.participants.some(person => person.id === me.id && (person.status === 'invited' || (person.status === 'joined' && item.id === ownedCallId)))) ?? null
  const latestCall = useRef(call)
  latestCall.current = call
  const speakerSettings = useRef({ muted: speakerMuted, id: speakerId })
  speakerSettings.current = { muted: speakerMuted, id: speakerId }
  const myStatus = call?.participants.find(person => person.id === me.id)?.status
  const currentCallId = call?.id
  const currentCallStatus = call?.status
  const currentCallExpiry = call?.localExpiry
  const participantFeedActive = !!currentCallId && myStatus === 'joined' && currentCallStatus !== 'ended'
  const [participantNotices, setParticipantNotices] = useState<ParticipantNotice[]>([])
  const expandedNotices = useRef(false)
  expandedNotices.current = call?.kind === 'group' || (call?.participants.length ?? 0) > 2
  const dismissParticipantNotice = useCallback((key: number) => {
    setParticipantNotices(current => current.filter(notice => notice.key !== key))
  }, [])
  useEffect(() => {
    setParticipantNotices([])
    if (!currentCallId || !participantFeedActive) return
    let cancelled = false
    let fetching = false
    let cursor = '0'
    let initialized = false
    let joinedSound: HTMLAudioElement | undefined
    let pendingJoinSounds = 0
    let playingJoinSound = false
    const playNextJoinSound = () => {
      if (cancelled || playingJoinSound || !pendingJoinSounds) return
      if (handSoundMuted.current) { pendingJoinSounds = 0; return }
      pendingJoinSounds--
      playingJoinSound = true
      joinedSound = new Audio('/sounds/gochat/participant-joined.wav')
      joinedSound.onended = () => { playingJoinSound = false; playNextJoinSound() }
      void joinedSound.play().catch(() => { playingJoinSound = false; pendingJoinSounds = 0 })
    }
    const readEvents = async () => {
      if (fetching) return
      fetching = true
      const replay = !initialized
      try {
        while (!cancelled) {
          const { data, error: failure } = await client.rpc('chat_call_participant_events_since', { p_call_id: currentCallId, p_after: cursor })
          if (cancelled || failure) return
          const events = (data ?? []) as ParticipantEvent[]
          initialized = true
          if (!events.length) return
          cursor = events[events.length - 1].id
          if (expandedNotices.current) {
            const notices = events.filter(event => event.profileId !== me.id).map(event => ({ key: Number(event.id), name: event.name, action: event.action }))
            if (notices.length) setParticipantNotices(current => [...current, ...notices])
            if (!replay && !handSoundMuted.current) {
              pendingJoinSounds += events.filter(event => event.profileId !== me.id && event.action === 'joined' && event.playJoinSound).length
              playNextJoinSound()
            }
          }
          if (events.length < 100) return
        }
      } catch { /* Retry from the last received cursor on the next poll. */ }
      finally { fetching = false }
    }
    void readEvents()
    const timer = window.setInterval(() => void readEvents(), 2000)
    return () => { cancelled = true; window.clearInterval(timer); joinedSound?.pause() }
  }, [currentCallId, participantFeedActive, client, me.id])
  const playEndTone = useCallRingtone(
    call?.status !== 'ended' && myStatus === 'invited' ? 'incoming' :
      call?.status === 'ringing' && call.callerId === me.id ? 'outgoing' : null,
    speakerMuted,
    callPopup,
    call,
    calls,
    me.id
  )

  useEffect(() => {
    if (!addPeople || !currentCallId) return
    let live = true
    setContactsLoading(true)
    setContactsError('')
    setCallContacts([])
    void Promise.resolve(client.rpc('chat_call_directory', { p_call_id: currentCallId })).then(result => {
      if (!live) return
      setContactsLoading(false)
      if (result.error) setContactsError('Could not load contacts. Close and reopen this panel to try again.')
      else setCallContacts((result.data ?? []) as { id: string; name: string; avatar: string | null }[])
    }).catch(() => {
      if (live) { setContactsLoading(false); setContactsError('Could not load contacts. Close and reopen this panel to try again.') }
    })
    return () => { live = false }
  }, [addPeople, currentCallId, client])

  const openCallWindow = useCallback(() => {
    if (popupRef.current && !popupRef.current.closed) { popupRef.current.focus(); return }
    const width = Math.min(940, window.screen.availWidth)
    const height = Math.min(720, window.screen.availHeight)
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2)
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2)
    const popup = window.open('', 'gochat-voice-call', `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`)
    if (!popup) { setCallHidden(false); return }
    popupRef.current = popup
    popup.document.title = 'GoChat'
    popup.document.body.style.cssText = 'margin:0;background:#0b1419;'
    popup.document.body.textContent = ''
    const base = popup.document.createElement('base')
    base.href = document.baseURI
    popup.document.head.appendChild(base)
    for (const source of document.querySelectorAll('link[rel="stylesheet"], style')) {
      popup.document.head.appendChild(source.cloneNode(true))
    }
    hideOnPopupClose.current = true
    popup.addEventListener('pagehide', () => {
      if (popupRef.current === popup) {
        popupRef.current = null
        setCallPopup(null)
        setCallHidden(hideOnPopupClose.current)
      }
    }, { once: true })
    setCallHidden(false)
    setCallPopup(popup)
  }, [])

  useEffect(() => () => {
    hideOnPopupClose.current = false
    popupRef.current?.close()
  }, [])

  useEffect(() => {
    if (!currentCallId || currentCallStatus === 'ended') {
      hideOnPopupClose.current = false
      popupRef.current?.close()
      setCallHidden(false)
    }
  }, [currentCallId, currentCallStatus])

  useEffect(() => {
    if (!deviceMenu) return
    const targetDocument = callPopup?.document ?? document
    const outside = (event: PointerEvent) => {
      if (event.target && !deviceMenuRef.current?.contains(event.target as Node)) setDeviceMenu(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDeviceMenu(false)
        deviceMenuRef.current?.querySelector('button')?.focus()
      }
    }
    targetDocument.addEventListener('pointerdown', outside)
    targetDocument.addEventListener('keydown', escape)
    return () => {
      targetDocument.removeEventListener('pointerdown', outside)
      targetDocument.removeEventListener('keydown', escape)
    }
  }, [deviceMenu, callPopup])

  useEffect(() => {
    if (!reactionPicker) return
    const targetDocument = callPopup?.document ?? document
    const outside = (event: PointerEvent) => {
      if (event.target && !reactionPickerRef.current?.contains(event.target as Node)) setReactionPicker(false)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setReactionPicker(false) }
    targetDocument.addEventListener('pointerdown', outside)
    targetDocument.addEventListener('keydown', escape)
    return () => {
      targetDocument.removeEventListener('pointerdown', outside)
      targetDocument.removeEventListener('keydown', escape)
    }
  }, [reactionPicker, callPopup])

  useEffect(() => {
    setDeviceMenu(false)
    setReactionPicker(false)
    setHandsPanel(false)
    setAddPeople(false)
    setPeopleSearch('')
    setPeopleSelection([])
  }, [callId])

  useEffect(() => {
    setRaisedHands([])
    if (!currentCallId || myStatus !== 'joined') return
    let stopped = false
    let request = 0
    let previous: Map<string, string> | null = null
    let sound: HTMLAudioElement | undefined
    const read = async () => {
      const sequence = ++request
      const result = await client.rpc('chat_call_raised_hands', { p_call_id: currentCallId })
      if (stopped || sequence !== request || result.error) return
      const hands = (result.data ?? []) as RaisedHand[]
      if (previous && previous.size === 0 && hands.length > 0 && !handSoundMuted.current) {
        sound?.pause()
        sound = new Audio('/sounds/gochat/hand-raised.wav')
        void sound.play().catch(() => undefined)
      }
      previous = new Map(hands.map(hand => [hand.id, hand.raisedAt]))
      setRaisedHands(hands)
      if (!hands.length) setHandsPanel(false)
    }
    const channel = client.channel(`gochat-hands-${currentCallId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_call_signals', filter: `recipient_id=eq.${me.id}` }, payload => {
        if (payload.new.call_id === currentCallId && payload.new.payload?.type === 'hand') void read()
      }).subscribe(() => void read())
    const timer = window.setInterval(() => void read(), 3000)
    void read()
    return () => {
      stopped = true
      window.clearInterval(timer)
      sound?.pause()
      void client.removeChannel(channel)
    }
  }, [client, currentCallId, me.id, myStatus])

  useEffect(() => {
    if (!currentCallId || myStatus !== 'joined') return
    let stopped = false
    const since = new Date().toISOString()
    const seen = new Set<number>()
    const show = (emoji: string) => {
      if (!callEmojis.includes(emoji)) return
      setReaction(emoji)
      if (reactionTimer.current) window.clearTimeout(reactionTimer.current)
      reactionTimer.current = window.setTimeout(() => setReaction(''), 2500)
    }
    const read = async () => {
      const result = await client.from('chat_call_signals').select('id,payload')
        .eq('call_id', currentCallId).eq('recipient_id', me.id)
        .eq('payload->>type', 'reaction').gte('created_at', since).order('id', { ascending: false }).limit(100)
      if (stopped || result.error) return
      for (const row of [...(result.data ?? [])].reverse()) {
        if (seen.has(row.id)) continue
        seen.add(row.id)
        show(row.payload?.emoji)
      }
    }
    const channel = client.channel(`gochat-reactions-${currentCallId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_call_signals', filter: `recipient_id=eq.${me.id}` }, () => void read())
      .subscribe(() => void read())
    const timer = window.setInterval(() => void read(), 3000)
    return () => {
      stopped = true
      window.clearInterval(timer)
      if (reactionTimer.current) window.clearTimeout(reactionTimer.current)
      setReaction('')
      void client.removeChannel(channel)
    }
  }, [client, currentCallId, me.id, myStatus])

  useEffect(() => {
    setCallPosition(null)
    dragOffset.current = null
  }, [currentCallId])

  useEffect(() => {
    const resize = () => {
      const rect = callWindowRef.current?.getBoundingClientRect()
      if (!rect) return
      setCallPosition(position => position && ({
        x: Math.max(0, Math.min(position.x, window.innerWidth - rect.width)),
        y: Math.max(0, Math.min(position.y, window.innerHeight - rect.height)),
      }))
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  useEffect(() => {
    if (currentCallStatus !== 'ended' && myStatus === 'joined' && ownedCallId === currentCallId && callId !== currentCallId) setCallId(currentCallId ?? null)
  }, [currentCallId, currentCallStatus, myStatus, callId, ownedCallId])

  const refresh = useCallback(async () => {
    const request = ++snapshotRequest.current
    const { data, error: failure } = await client.rpc('chat_call_snapshot')
    if (!failure && request === snapshotRequest.current) setCalls(((data ?? []) as Call[]).map(item => ({ ...item,
      localExpiry: item.expiresAt && item.serverNow ? Date.now() + Date.parse(item.expiresAt) - Date.parse(item.serverNow) : undefined,
    })))
  }, [client])

  // Realtime notifications can be delayed or missed. Keep an active call's
  // state current even when its notification channel is disconnected.
  useEffect(() => {
    if (!currentCallId || currentCallStatus !== 'active') return
    const timer = window.setInterval(() => void refresh(), 3000)
    return () => window.clearInterval(timer)
  }, [currentCallId, currentCallStatus, refresh])

  useEffect(() => {
    if (!currentCallId || call?.mediaType !== 'video' || myStatus !== 'joined') return
    const timer = window.setInterval(() => {
      if (!meetWindow.current?.closed) return
      meetWindow.current = null
      const action = call.callerId === me.id ? 'end' : 'leave'
      void meetRequest({ action, callId: currentCallId })
        .then(() => { rememberCall(null); setCallId(null) })
        .catch(failure => setError(callError(failure)))
        .finally(() => void refresh())
    }, 2000)
    return () => window.clearInterval(timer)
  }, [currentCallId, call?.mediaType, call?.callerId, myStatus, me.id, rememberCall, refresh])

  useEffect(() => {
    if (!currentCallId || currentCallStatus !== 'ringing' || !currentCallExpiry) return
    const expire = () => {
      setExpiredRingingId(currentCallId)
      void Promise.resolve(client.rpc('chat_call_expire')).catch(() => undefined).finally(() => void refresh())
    }
    const timer = window.setTimeout(expire, Math.max(0, currentCallExpiry - Date.now()))
    return () => window.clearTimeout(timer)
  }, [currentCallId, currentCallStatus, currentCallExpiry, client, refresh])

  const releasePendingMicrophone = useCallback(() => {
    pendingMicrophone.current?.getTracks().forEach(track => track.stop())
    pendingMicrophone.current = null
  }, [])

  useEffect(() => () => releasePendingMicrophone(), [releasePendingMicrophone])

  const prepareMicrophone = useCallback(async () => {
    releasePendingMicrophone()
    try {
      pendingMicrophone.current = await captureMicrophone()
      return true
    } catch (failure) {
      setError(microphoneError(failure))
      return false
    }
  }, [releasePendingMicrophone])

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
    if (!currentCallId || currentCallStatus === 'ended') return
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [currentCallId, currentCallStatus])

  const begin = useCallback(async (target: AudioCallChat, invitees: string[], media: 'voice' | 'video' = 'voice') => {
    if (starting.current) return
    if (!invitees.length) { setError('Choose someone to call.'); return }
    starting.current = true
    setBusy(true); setError(null)
    if (media === 'video') {
      const tab = window.open('about:blank', '_blank')
      try {
        if (!tab) throw new Error('Allow pop-ups to open Google Meet.')
        const result = await meetRequest({ action: 'start', conversationId: target.id, invitees })
        if (!result.callId || !result.url) throw new Error('Google Meet did not return a meeting.')
        meetWindow.current = tab
        tab.location.href = result.url
        rememberCall(result.callId)
        setGroupDraft(null); setCallId(result.callId); void refresh()
      } catch (failure) {
        tab?.close()
        setError(callError(failure))
      } finally { starting.current = false; setBusy(false) }
      return
    }
    try {
      if (!await prepareMicrophone()) {
        return
      }
      openCallWindow()
      const transport = initialCallTransport(invitees.length)
      const result = await client.rpc('chat_call_start', { p_conversation_id: target.id, p_invitees: invitees, p_transport: transport })
      if (result.error) { releasePendingMicrophone(); hideOnPopupClose.current = false; popupRef.current?.close(); setError(result.error.message); return }
      rememberCall(result.data as string)
      setGroupDraft(null); setCallId(result.data as string); void refresh()
    } catch (failure) {
      releasePendingMicrophone()
      hideOnPopupClose.current = false
      popupRef.current?.close()
      setError(callError(failure))
    } finally { starting.current = false; setBusy(false) }
  }, [client, refresh, openCallWindow, prepareMicrophone, releasePendingMicrophone, rememberCall])

  const start = useCallback((target: AudioCallChat, media: 'voice' | 'video' = 'voice') => {
    setError(null)
    if (calls.some(item => item.status !== 'ended' && item.participants.some(person => person.id === me.id && ['invited', 'joined'].includes(person.status)))) {
      if (!calls.some(item => item.status !== 'ended' && item.mediaType === 'video')) openCallWindow()
      setCallId(calls.find(item => item.status !== 'ended' && item.participants.some(person => person.id === me.id && ['invited', 'joined'].includes(person.status)))?.id ?? null)
      return
    }
    if (target.kind === 'group') { setDraftMedia(media); setGroupDraft(target); setSelectedInvitees(target.members.filter(person => person.id !== me.id).slice(0, 31).map(person => person.id)); return }
    const other = target.members.find(person => person.id !== me.id)
    if (other) void begin(target, [other.id], media)
  }, [begin, calls, me.id, openCallWindow])
  useImperativeHandle(ref, () => ({ start }), [start])

  async function act(action: 'join' | 'decline' | 'leave' | 'end') {
    if (!call || busy) return
    setBusy(true); setError(null)
    if (call.mediaType === 'video') {
      const tab = action === 'join' ? window.open('about:blank', '_blank') : null
      try {
        if (action === 'join' && !tab) throw new Error('Allow pop-ups to open Google Meet.')
        if (action === 'join') {
          const result = await client.rpc('chat_call_act', { p_call_id: call.id, p_action: action })
          if (result.error) throw new Error(result.error.message)
        } else {
          await meetRequest({ action, callId: call.id })
        }
        if (action === 'join' && tab) {
          const meeting = await meetRequest({ action: 'join', callId: call.id })
          if (!meeting.url) throw new Error('Meeting unavailable.')
          meetWindow.current = tab
          tab.location.href = meeting.url
          rememberCall(call.id); setCallId(call.id)
        } else {
          meetWindow.current?.close(); meetWindow.current = null
          playEndTone(call.id); setCallId(null); rememberCall(null)
        }
        void refresh()
      } catch (failure) { tab?.close(); setError(callError(failure)); void refresh() }
      finally { setBusy(false) }
      return
    }
    if (action === 'join') {
      // Preserve the click's user activation for browsers that block popups.
      openCallWindow()
      if (!await prepareMicrophone()) { setBusy(false); return }
    }
    let result
    try {
      const deadline = Date.now() + 45000
      do {
        result = await client.rpc('chat_call_act', { p_call_id: call.id, p_action: action })
        if (action !== 'join' || result.error?.message !== 'Call is preparing for another participant' || Date.now() >= deadline) break
        await new Promise(resolve => window.setTimeout(resolve, 1000))
      } while (true)
    } catch (failure) {
      releasePendingMicrophone()
      setError(callError(failure))
      return
    } finally { setBusy(false) }
    if (result.error) { releasePendingMicrophone(); setError(result.error.message); return }
    if (action === 'join') { rememberCall(call.id); setCallId(call.id) }
    if (action !== 'join') {
      playEndTone(call.id)
      releasePendingMicrophone()
      closeSession()
      setCalls(current => current.map(item => item.id !== call.id ? item : {
        ...item,
        status: action === 'end' ? 'ended' : item.status,
        participants: item.participants.map(person => person.id === me.id
          ? { ...person, status: action === 'decline' ? 'declined' : 'left' }
          : person),
      }))
      setCallId(null)
      rememberCall(null)
    }
    void refresh()
  }

  const closeSession = useCallback(() => {
    const staged = handoff.current
    if (staged) {
      staged.closed = true
      staged.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
      void staged.room.disconnect(false)
      handoff.current = null
    }
    const current = session.current
    if (!current) { releaseTabLock.current?.(); releaseTabLock.current = null; return }
    current.closed = true
    releaseScreenLease()
    current.screen?.close()
    screenCapture.current?.getTracks().forEach(track => { track.onended = null; track.stop() })
    screenCapture.current = null
    setSharingScreen(false)
    setScreenStreams({})
    screenTracks.current.clear()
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
  }, [client, releaseScreenLease])

  useEffect(() => {
    if (!call || myStatus !== 'joined' || call.status === 'ended' || call.mediaType === 'video') { closeSession(); return }
    const key = `${call.id}:${call.transport}`
    if (session.current?.key === key) return
    const staged = handoff.current
    const existing = session.current
    if (call.transport === 'room' && existing?.key === `${call.id}:mesh` && staged?.published && !staged.closed) {
      // Keep the microphone and tab lock. The room is already connected and
      // subscribed, so retire the peer links only after the server commits.
      staged.promoted = true
      staged.audios.forEach(audio => { audio.muted = speakerSettings.current.muted })
      existing.screen?.close()
      existing.screen = undefined
      existing.peers.forEach(peer => peer.close())
      existing.peers.clear()
      existing.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
      if (existing.signalTimer) window.clearInterval(existing.signalTimer)
      if (existing.signalChannel) void client.removeChannel(existing.signalChannel)
      existing.signalTimer = undefined
      existing.signalChannel = undefined
      existing.ensurePeer = undefined
      existing.key = key
      existing.room = staged.room
      existing.audios = staged.audios
      handoff.current = null
      setScreenStreams(previous => ({
        ...(previous[me.id] ? { [me.id]: previous[me.id] } : {}),
        ...Object.fromEntries(staged.screens),
      }))
      screenTracks.current = staged.screenTracks
      setConnection('')
      return
    }
    closeSession()
    let cancelled = false
    const lockAbort = new AbortController()
    void (async () => {
      try {
        if (navigator.locks) {
          const acquired = await new Promise<boolean>(resolve => {
            void navigator.locks.request(`gochat-audio-${me.id}`, { signal: lockAbort.signal }, async lock => {
              if (!lock || cancelled) { resolve(false); return }
              await new Promise<void>(release => { releaseTabLock.current = release; resolve(true) })
            }).catch(() => resolve(false))
          })
          if (!acquired || cancelled) return
        }
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot access a microphone.')
        setConnection('Connecting…')
        let stream = pendingMicrophone.current
        pendingMicrophone.current = null
        if (!stream) {
          try { stream = await captureMicrophone() }
          catch (failure) { throw new Error(microphoneError(failure)) }
        }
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
          room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
            if (track.kind === 'video') {
              const stream = new MediaStream([track.mediaStreamTrack])
              if (publication.source === Track.Source.ScreenShare) {
                screenTracks.current.set(participant.identity, track as RemoteVideoTrack)
                updateScreen(participant.identity, stream); return
              }
              return
            }
            if (track.kind !== 'audio') return
            const element = track.attach() as HTMLAudioElement
            element.autoplay = true
            element.muted = speakerMuted
            if (speakerId && 'setSinkId' in element) void element.setSinkId(speakerId).catch(() => undefined)
            current.audios.set(track.mediaStreamTrack.id, element)
          })
          room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
            if (track.kind === 'video') {
              if (publication.source === Track.Source.ScreenShare) {
                screenTracks.current.delete(participant.identity)
                updateScreen(participant.identity, null); return
              }
              return
            }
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
            const screen = screenCapture.current?.getVideoTracks()[0]
            if (screen) await room.localParticipant.publishTrack(screen, { ...screenPublishOptions, source: Track.Source.ScreenShare })
            setConnection('')
          } catch (failure) {
            const message = callError(failure)
            if (isCapacityFailure(message)) {
              const fallback = await client.rpc('chat_call_fallback', { p_call_id: call.id })
              if (fallback.error) throw fallback.error
              const reset = ` The group service allowance resets ${nextMonthlyReset()}.`
              setError(fallback.data === 'ended' && call.kind === 'direct'
                ? 'The call ended because neither connection path was available.'
                : fallback.data === 'ended' ? `This call ended because direct calling supports up to six people. Everyone was notified.${reset}` : `The call is switching to a smaller direct connection.${reset}`)
              void refresh()
            } else throw failure
          }
        } else {
          const send = async (to: string, payload: Signal['payload']) => {
            for (let attempt = 0; ; attempt++) {
              if (current.closed) throw new Error('Call closed.')
              const result = await client.rpc('chat_call_signal', { p_call_id: call.id, p_recipient_id: to, p_payload: payload })
              if (!result.error) return
              if (attempt >= 2) throw new Error(result.error.message)
              await new Promise(resolve => window.setTimeout(resolve, 250 * 2 ** attempt))
            }
          }
          current.screen = new MeshScreenShare(config.iceServers, send, updateScreen, () => {
            if (!current.closed) setError('Screen sharing connection interrupted. Stop sharing and try again.')
          })
          if (screenCapture.current) void current.screen.sync(screenCapture.current,
            (latestCall.current?.participants ?? []).filter(p => p.id !== me.id && p.status === 'joined').map(p => p.id))
          const queued = new Map<string, RTCIceCandidateInit[]>()
          const answers = new Map<number, RTCSessionDescriptionInit>()
          const appliedDescriptions = new Set<number>()
          const signalFailures = new Map<number, number>()
          let relayRequested = false
          const tryRelay = () => {
            if (current.closed || relayRequested || call.kind !== 'direct') return
            relayRequested = true
            setConnection('Trying a relay connection…')
            void Promise.resolve(client.rpc('chat_call_use_room', { p_call_id: call.id })).then(result => {
              if (current.closed) return
              if (result.error) {
                relayRequested = false
                setConnection('Connection interrupted. Retrying…')
              } else void refresh()
            }).catch(() => {
              if (!current.closed) { relayRequested = false; setConnection('Connection interrupted. Retrying…') }
            })
          }
          const ensure = (personId: string) => {
            let peer = current.peers.get(personId)
            if (peer) return peer
            peer = new RTCPeerConnection({ iceServers: config.iceServers, bundlePolicy: 'max-bundle' })
            current.peers.set(personId, peer)
            const connectionDeadline = window.setTimeout(() => {
              if (!current.closed && peer?.connectionState !== 'connected' && peer?.connectionState !== 'closed') tryRelay()
            }, 15000)
            stream.getTracks().forEach(track => peer!.addTrack(track, stream))
            peer.onicecandidate = event => { if (event.candidate) void send(personId, { type: 'candidate', candidate: event.candidate.toJSON() }).catch(() => { /* ICE candidates are best effort; other candidates or relay can connect. */ }) }
            peer.ontrack = event => {
              if (event.track.kind === 'video') {
                return
              }
              let audio = current.audios.get(personId)
              if (!audio) { audio = new Audio(); audio.autoplay = true; current.audios.set(personId, audio) }
              audio.srcObject = event.streams[0] ?? new MediaStream([event.track])
              audio.muted = speakerMuted
              if (speakerId && 'setSinkId' in audio) void audio.setSinkId(speakerId).catch(() => undefined)
              void audio.play().catch(() => setConnection('Click the call window to enable audio.'))
            }
            peer.onconnectionstatechange = () => {
              if (peer!.connectionState === 'connected' || peer!.connectionState === 'closed') {
                window.clearTimeout(connectionDeadline)
                if (peer!.connectionState === 'connected') setConnection('')
              }
              setPeerStates(previous => ({ ...previous, [personId]: peer!.connectionState }))
              if (peer!.connectionState === 'failed') {
                if (call.kind === 'direct' && !relayRequested) {
                  tryRelay()
                  return
                }
                setConnection('A direct connection could not be established. Reconnect to try again.')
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
            if (signal.payload.type.startsWith('screen-')) {
              await current.screen?.receive(signal.sender_id, signal.payload as ScreenSignal)
              return
            }
            if (!['offer', 'answer', 'candidate'].includes(signal.payload.type)) return
            const cachedAnswer = answers.get(signal.id)
            if (cachedAnswer) {
              await send(signal.sender_id, { type: 'answer', sdp: cachedAnswer })
              answers.delete(signal.id)
              return
            }
            const peer = ensure(signal.sender_id)
            if (signal.payload.type === 'candidate' && signal.payload.candidate) {
              if (!peer.remoteDescription) queued.set(signal.sender_id, [...(queued.get(signal.sender_id) ?? []), signal.payload.candidate])
              else await peer.addIceCandidate(signal.payload.candidate).catch(() => undefined)
              return
            }
            if (!signal.payload.sdp) return
            if (!appliedDescriptions.has(signal.id)) {
              await peer.setRemoteDescription(signal.payload.sdp)
              appliedDescriptions.add(signal.id)
            }
            const candidates = queued.get(signal.sender_id) ?? []
            while (candidates.length) {
              await peer.addIceCandidate(candidates[0]).catch(() => undefined)
              candidates.shift()
            }
            queued.delete(signal.sender_id)
            if (signal.payload.type === 'offer') {
              const answer = await peer.createAnswer()
              await peer.setLocalDescription(answer)
              answers.set(signal.id, answer)
              await send(signal.sender_id, { type: 'answer', sdp: answer })
              answers.delete(signal.id)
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
                try {
                  await receive(signal)
                  current.lastSignal = signal.id
                  signalFailures.delete(signal.id)
                  appliedDescriptions.delete(signal.id)
                } catch {
                  const failures = (signalFailures.get(signal.id) ?? 0) + 1
                  signalFailures.set(signal.id, failures)
                  if (failures >= 5) {
                    // A single stale signal must not block all subsequent negotiation.
                    current.lastSignal = signal.id
                    signalFailures.delete(signal.id)
                    answers.delete(signal.id)
                    appliedDescriptions.delete(signal.id)
                    continue
                  } else setConnection('Connection interrupted. Retrying...')
                  return
                }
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
    return () => { cancelled = true; lockAbort.abort() }
  // Connection lifecycle is keyed to the server call and transport. Participant updates are handled below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.id, call?.transport, myStatus, retryNonce])

  useEffect(() => () => closeSession(), [closeSession])

  useEffect(() => { automaticRetries.current = 0 }, [currentCallId])
  useEffect(() => {
    if (!currentCallId || myStatus !== 'joined' || error || automaticRetries.current >= 3 ||
      !(connection.startsWith('Connection lost') || connection.includes('Reconnect to try again'))) return
    const timer = window.setTimeout(() => {
      automaticRetries.current += 1
      closeSession()
      setConnection('Reconnecting…')
      setRetryNonce(value => value + 1)
    }, 1500 * (automaticRetries.current + 1))
    return () => window.clearTimeout(timer)
  }, [connection, currentCallId, myStatus, error, closeSession, retryNonce])

  useEffect(() => {
    if (!currentCallId || myStatus !== 'joined' || call?.mediaType === 'video' || call?.transport !== 'mesh' || currentCallStatus === 'ended') return
    let stopped = false
    let polling = false
    let failedGeneration: string | undefined
    const discard = (stage: RoomHandoff) => {
      stage.closed = true
      stage.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
      void stage.room.disconnect(false)
      if (handoff.current === stage) handoff.current = null
    }
    const poll = async () => {
      const current = session.current
      if (polling || !current || current.key !== `${currentCallId}:mesh` || current.closed) return
      polling = true
      try {
        const result = await client.rpc('chat_call_handoff', { p_call_id: currentCallId })
        if (stopped || current.closed || result.error) return
        const state = result.data as { state: string; generation?: string }
        let stage = handoff.current
        if (state.state === 'committed') { void refresh(); return }
        if (state.state !== 'pending' || !state.generation) {
          if (stage) discard(stage)
          if (state.state === 'failed' && state.generation !== failedGeneration) {
            failedGeneration = state.generation
            setError('The additional invitation could not be delivered. The existing call is still connected. Try inviting again.')
          }
          return
        }
        if (stage && stage.generation !== state.generation) { discard(stage); stage = null }
        if (!stage) {
          const response = await fetch('/api/gochat/calls/config', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ callId: currentCallId, handoffGeneration: state.generation })
          })
          const config = await response.json() as Config
          if (stopped || current.closed || !response.ok || config.transport !== 'room') return
          const room = new Room({ adaptiveStream: true })
          stage = { generation: state.generation, room, audios: new Map(), audioPeers: new Set(), videos: new Map(), screens: new Map(), screenTracks: new Map(), published: false, promoted: false, closed: false }
          const prepared = stage
          handoff.current = prepared
          room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
            if (prepared.closed) return
            if (track.kind === 'audio') {
              const audio = track.attach() as HTMLAudioElement
              audio.autoplay = true
              audio.muted = !prepared.promoted || speakerSettings.current.muted
              if (speakerSettings.current.id && 'setSinkId' in audio) void audio.setSinkId(speakerSettings.current.id).catch(() => undefined)
              prepared.audios.set(track.mediaStreamTrack.id, audio)
              prepared.audioPeers.add(participant.identity)
            } else if (track.kind === 'video') {
              const stream = new MediaStream([track.mediaStreamTrack])
              if (publication.source === Track.Source.ScreenShare) {
                prepared.screens.set(participant.identity, stream)
                prepared.screenTracks.set(participant.identity, track as RemoteVideoTrack)
                if (prepared.promoted) updateScreen(participant.identity, stream)
                return
              }
            }
          })
          room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
            if (track.kind === 'audio') {
              const audio = prepared.audios.get(track.mediaStreamTrack.id)
              if (audio) { track.detach(audio); audio.pause(); audio.srcObject = null }
              prepared.audios.delete(track.mediaStreamTrack.id)
              prepared.audioPeers.delete(participant.identity)
              if (!prepared.promoted && !prepared.closed) {
                void client.rpc('chat_call_handoff', { p_call_id: currentCallId, p_generation: prepared.generation, p_ready: false })
              }
            } else if (track.kind === 'video') {
              if (publication.source === Track.Source.ScreenShare) {
                prepared.screens.delete(participant.identity)
                prepared.screenTracks.delete(participant.identity)
                if (prepared.promoted) updateScreen(participant.identity, null)
                return
              }
            }
          })
          room.on(RoomEvent.Disconnected, () => {
            prepared.published = false
            if (!prepared.promoted && !prepared.closed) {
              void client.rpc('chat_call_handoff', { p_call_id: currentCallId, p_generation: prepared.generation, p_ready: false })
              discard(prepared)
            } else if (prepared.promoted && !current.closed) setConnection('Connection lost. Reconnect to try again.')
          })
          try {
            await room.connect(config.url, config.token, { autoSubscribe: true })
            if (prepared.closed || current.closed || stopped) { discard(prepared); return }
            for (const track of current.stream.getTracks()) {
              await room.localParticipant.publishTrack(track, { name: track.kind === 'audio' ? 'microphone' : 'camera' })
            }
            const screen = screenCapture.current?.getVideoTracks()[0]
            if (screen) await room.localParticipant.publishTrack(screen, { ...screenPublishOptions, source: Track.Source.ScreenShare })
            prepared.published = true
          } catch { discard(prepared); return }
        }
        const joined = latestCall.current?.participants.filter(person => person.status === 'joined' && person.id !== me.id) ?? []
        if (!stage.closed && roomHandoffReady(stage.published, joined.map(person => person.id), stage.audioPeers)) {
          const ack = await client.rpc('chat_call_handoff', { p_call_id: currentCallId, p_generation: stage.generation, p_ready: true })
          if (!ack.error && (ack.data as { state: string }).state === 'committed') void refresh()
        }
      } catch { /* Leave the existing mesh active and retry preparation. */ }
      finally { polling = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => { stopped = true; window.clearInterval(timer) }
  // The staged room survives the transport change and is promoted by the connection lifecycle.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCallId, currentCallStatus, call?.transport, myStatus, client, me.id, refresh])

  useEffect(() => {
    if (!call || call.transport !== 'mesh' || myStatus !== 'joined' || session.current?.key !== `${call.id}:mesh`) return
    const current = session.current
    for (const person of call.participants) if (person.id !== me.id && person.status === 'joined') current.ensurePeer?.(person.id)
    const ids = call.participants.filter(person => person.id !== me.id && person.status === 'joined').map(person => person.id)
    current.screen?.prune(ids)
    if (screenCapture.current) void current.screen?.sync(screenCapture.current, ids)
  }, [call, client, me.id, myStatus, speakerMuted])

  useEffect(() => {
    if (!call || call.status !== 'ended') return
    if (callIdRef.current === call.id) {
      closeSession()
      setCallId(null)
      setError(call.endReason === 'small_call_limit'
        ? 'The call ended because direct calling supports up to six people. Everyone was notified.'
        : call.endReason === 'relay_unavailable' ? 'The call ended because neither connection path was available.'
        : null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.id, call?.status, call?.endReason])

  useEffect(() => { session.current?.stream.getAudioTracks().forEach(track => { track.enabled = !muted }) }, [muted])
  useEffect(() => { session.current?.audios.forEach(audio => { audio.muted = speakerMuted }) }, [speakerMuted])
  useEffect(() => { if (speakerId) session.current?.audios.forEach(audio => { if ('setSinkId' in audio) void audio.setSinkId(speakerId).catch(() => undefined) }) }, [speakerId])

  // Restart a pending handoff so its published tracks reflect the current share.
  const resetScreenHandoff = useCallback(async () => {
    const staged = handoff.current
    const id = callIdRef.current
    if (!staged || staged.promoted || !id) return
    staged.closed = true
    handoff.current = null
    staged.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
    await Promise.resolve(client.rpc('chat_call_handoff', { p_call_id: id, p_generation: staged.generation, p_ready: false })).catch(() => undefined)
    await staged.room.disconnect(false).catch(() => undefined)
  }, [client])

  const stopScreen = useCallback(async () => {
    const stream = screenCapture.current
    if (!stream) return
    screenCapture.current = null
    const track = stream.getVideoTracks()[0]
    stream.getTracks().forEach(item => { item.onended = null; item.stop() })
    setSharingScreen(false)
    updateScreen(me.id, null)
    const current = session.current
    if (current?.screen) await current.screen.stop()
    if (current?.room && track) await current.room.localParticipant.unpublishTrack(track, false).catch(() => undefined)
    releaseScreenLease()
    await resetScreenHandoff()
  }, [me.id, releaseScreenLease, resetScreenHandoff, updateScreen])

  useEffect(() => {
    if (!currentCallId || myStatus !== 'joined' || currentCallStatus === 'ended') {
      setScreenOwner(null)
      return
    }
    let cancelled = false
    let pending = false
    const poll = async () => {
      if (pending) return
      pending = true
      const lease = screenLease.current
      try {
        const result = await client.rpc('chat_call_screen_share', {
          p_call_id: currentCallId,
          p_action: lease ? 'renew' : 'status',
          p_session_id: lease?.sessionId ?? null,
        }).abortSignal(AbortSignal.timeout(7000))
        if (cancelled || screenLease.current !== lease) return
        if (result.error) {
          if (lease && Date.now() - screenRenewedAt.current >= 18000) { void stopScreen(); setError('Screen sharing stopped because its connection was lost.') }
          return
        }
        if (lease && (result.data as { mine: boolean }).mine) screenRenewedAt.current = Date.now()
        const status = result.data as { ownerId: string | null; mine: boolean }
        setScreenOwner(status.ownerId)
        if (lease && !status.mine) { void stopScreen(); setError('Screen sharing stopped because the presenter changed.') }
      } catch {
        if (!cancelled && lease && screenLease.current === lease && Date.now() - screenRenewedAt.current >= 18000) {
          void stopScreen()
          setError('Screen sharing stopped because its connection was lost.')
        }
      } finally { pending = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [client, currentCallId, currentCallStatus, myStatus, stopScreen])

  const toggleScreen = async () => {
    if (screenBusy) return
    if (screenCapture.current) { await stopScreen(); return }
    if (!navigator.mediaDevices?.getDisplayMedia || !window.isSecureContext) {
      setError('Screen sharing requires a supported browser on HTTPS or localhost.')
      return
    }
    const current = session.current
    if (!current || current.closed) return
    setScreenBusy(true)
    setError(null)
    let capture: MediaStream | null = null
    try {
      // Invoke directly from the click so the browser can show its picker.
      capture = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: SCREEN_FRAME_RATE } }, audio: false,
      })
      const track = capture.getVideoTracks()[0]
      if (track) track.contentHint = 'detail'
      if (!track || current.closed || session.current !== current) { capture.getTracks().forEach(t => t.stop()); return }
      const lease = { callId: call!.id, sessionId: crypto.randomUUID() }
      const claim = await client.rpc('chat_call_screen_share', {
        p_call_id: lease.callId, p_action: 'claim', p_session_id: lease.sessionId,
      })
      if (claim.error) throw new Error(claim.error.message)
      if (!(claim.data as { mine: boolean }).mine) {
        capture.getTracks().forEach(t => t.stop())
        setScreenOwner((claim.data as { ownerId: string | null }).ownerId)
        setError('Someone is already sharing their screen.')
        return
      }
      screenLease.current = lease
      screenRenewedAt.current = Date.now()
      if (current.closed || session.current !== current) {
        capture.getTracks().forEach(t => t.stop()); releaseScreenLease(); return
      }
      setScreenOwner(me.id)
      screenCapture.current = capture
      track.onended = () => { void stopScreen() }
      setSharingScreen(true)
      updateScreen(me.id, capture)
      await resetScreenHandoff()
      if (current.room) await current.room.localParticipant.publishTrack(track, { ...screenPublishOptions, source: Track.Source.ScreenShare })
      else if (current.screen) {
        const ids = (latestCall.current?.participants ?? []).filter(p => p.id !== me.id && p.status === 'joined').map(p => p.id)
        await current.screen.sync(capture, ids)
      } else throw new Error('The call is still connecting.')
      if (screenCapture.current !== capture || current.closed) return
      setSharingScreen(true)
      updateScreen(me.id, capture)
    } catch (failure) {
      if (capture) {
        capture.getTracks().forEach(t => { t.onended = null; t.stop() })
        if (screenCapture.current === capture) screenCapture.current = null
        if (current.screen) void current.screen.stop()
        releaseScreenLease()
        setSharingScreen(false)
        updateScreen(me.id, null)
      }
      if (!(failure instanceof Error && ['NotAllowedError', 'AbortError'].includes(failure.name))) {
        setError('Screen sharing could not start. Please try again.')
      }
    } finally { setScreenBusy(false) }
  }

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
      const staged = handoff.current
      if (staged && !staged.closed) {
        staged.published = false
        try {
          await client.rpc('chat_call_handoff', { p_call_id: call!.id, p_generation: staged.generation, p_ready: false })
          await staged.room.localParticipant.unpublishTrack(previous, false)
          await staged.room.localParticipant.publishTrack(track, { name: 'microphone' })
          staged.published = true
        } catch {
          staged.closed = true
          staged.audios.forEach(audio => { audio.pause(); audio.srcObject = null })
          void staged.room.disconnect(false)
          if (handoff.current === staged) handoff.current = null
        }
      }
      previous.stop()
      void navigator.mediaDevices.enumerateDevices().then(setDevices)
    } catch { setError('The selected microphone is unavailable. Check its permission or choose another device.') }
  }

  const expandedCall = call?.kind === 'group' || (call?.participants.filter(person => ['joined', 'invited'].includes(person.status)).length ?? 0) > 2
  const name = call?.kind === 'group' ? (call?.title || 'Group call') : call?.participants.find(person => person.id !== me.id)?.name ?? 'Voice call'
  const joined = call?.participants.filter(person => person.status === 'joined') ?? []
  const myHandRaised = raisedHands.some(hand => hand.id === me.id)
  const setHand = async (raised: boolean) => {
    if (!call || handBusy) return
    setHandBusy(true)
    setReactionPicker(false)
    try {
      const result = await client.rpc('chat_call_set_hand', { p_call_id: call.id, p_raised: raised })
      if (result.error) { setError(result.error.message); return }
      setRaisedHands(current => raised
        ? [...current.filter(hand => hand.id !== me.id), { id: me.id, raisedAt: new Date().toISOString() }]
        : current.filter(hand => hand.id !== me.id))
    } finally { setHandBusy(false) }
  }
  const available = callContacts.filter(person => person.name.toLowerCase().includes(peopleSearch.trim().toLowerCase()))
  const frequent = peopleSearch.trim() ? [] : available.map(person => ({
    person, count: calls.filter(previous => previous.id !== call?.id && previous.participants.some(p => p.id === person.id && p.joinedAt)).length,
  })).filter(item => item.count > 0).sort((a, b) => b.count - a.count).slice(0, 3).map(item => item.person)
  const otherContacts = available.filter(person => !frequent.some(item => item.id === person.id))
  // Invitations beyond the mesh ceiling initiate a staged room handoff.
  const remainingSlots = Math.max(0, GOCHAT_ROOM_LIMIT - (call?.participants.filter(person => ['joined', 'invited'].includes(person.status)).length ?? 0))

  if (typeof document === 'undefined') return null
  if (call?.mediaType === 'video' && call.status !== 'ended' && (myStatus === 'invited' || myStatus === 'joined')) {
    const openMeet = async () => {
      if (meetWindow.current && !meetWindow.current.closed) { meetWindow.current.focus(); return }
      const tab = window.open('about:blank', '_blank')
      if (!tab) { setError('Allow pop-ups to open Google Meet.'); return }
      try {
        const result = await meetRequest({ action: 'join', callId: call.id })
        if (!result.url) throw new Error('Meeting unavailable.')
        meetWindow.current = tab; tab.location.href = result.url
      } catch (failure) { tab.close(); setError(callError(failure)) }
    }
    if (callHidden && myStatus === 'joined') return createPortal(
      <button className="fixed bottom-5 right-5 z-[140] rounded-full bg-[#0b1419] px-5 py-3 text-white shadow-xl" onClick={() => setCallHidden(false)}>Return to video call</button>, document.body)
    return createPortal(<div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-label="Google Meet video call" className="w-full max-w-md rounded-2xl bg-[#0b1419] p-6 text-white shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-medium">{myStatus === 'invited' ? 'Incoming video call' : 'Video call · Google Meet'}</h2>
          {myStatus === 'joined' && <button aria-label="Minimize" onClick={() => setCallHidden(true)}><X size={20}/></button>}
        </div>
        <p className="mt-2 text-[#b4bdc0]">{call.title || call.participants.find(person => person.id !== me.id)?.name || 'Video call'}</p>
        {error && <p role="alert" className="mt-3 text-sm text-[#ffadad]">{error}</p>}
        {myStatus === 'invited' ? <div className="mt-5 flex gap-3">
          <button disabled={busy} onClick={() => void act('decline')} className="rounded-full bg-[#d93935] px-5 py-2">Decline</button>
          <button disabled={busy} onClick={() => void act('join')} className="rounded-full bg-[#1daa61] px-5 py-2">Accept</button>
        </div> : <>
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={() => void openMeet()} className="rounded-full bg-[#1daa61] px-4 py-2">Open Google Meet</button>
            <button onClick={() => setAddPeople(value => !value)} className="rounded-full bg-white/10 px-4 py-2">Add people</button>
            <button disabled={busy} onClick={() => void act(call.callerId === me.id ? 'end' : 'leave')} className="rounded-full bg-[#d93935] px-4 py-2">{call.callerId === me.id ? 'End call' : 'Leave call'}</button>
          </div>
          {addPeople && <div className="mt-4">
            <input aria-label="Search people" placeholder="Search" value={peopleSearch} onChange={event => setPeopleSearch(event.target.value)} className="w-full rounded-lg bg-white/10 p-2"/>
            <div className="mt-2 max-h-52 overflow-y-auto">{callContacts.filter(person => person.name.toLowerCase().includes(peopleSearch.toLowerCase())).map(person => {
              const added = call.participants.some(p => p.id === person.id && ['joined', 'invited'].includes(p.status))
              return <label key={person.id} className="flex gap-2 py-2"><input type="checkbox" disabled={added} checked={added || peopleSelection.includes(person.id)} onChange={event => setPeopleSelection(current => event.target.checked ? [...current, person.id] : current.filter(id => id !== person.id))}/>{person.name}</label>
            })}</div>
            {contactsError && <p role="alert">{contactsError}</p>}
            <button disabled={busy || !peopleSelection.length} className="mt-2 rounded-full bg-[#1daa61] px-4 py-2 disabled:opacity-50" onClick={async () => {
              setBusy(true); setError(null)
              try {
                for (const id of peopleSelection) {
                  await meetRequest({ action: 'invite', callId: call.id, profileId: id })
                }
                setPeopleSelection([]); setAddPeople(false)
              } catch (failure) { setError(callError(failure)) }
              finally { setBusy(false); void refresh() }
            }}>Invite</button>
          </div>}
        </>}
      </div>
    </div>, document.body)
  }
  return createPortal(<>
    {callPopup && (!call || call.status === 'ended') && createPortal(
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeContent: 'center', gap: 12, textAlign: 'center', background: '#0b1419', color: '#f1f4f5', fontFamily: 'system-ui' }} role="status">
        <strong>GoChat call</strong>
        <span style={{ color: '#b4bdc0', fontSize: 14 }}>Connecting call…</span>
      </div>, callPopup.document.body)}
    {groupDraft && <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/55 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Start group voice call" className="w-full max-w-md rounded-2xl bg-white p-6 text-[#182126] shadow-2xl">
      <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Start {draftMedia} call</h2><button aria-label="Close" onClick={() => setGroupDraft(null)}><X/></button></div>
        <p className="mt-1 text-sm text-[#66726c]">Choose members from {groupDraft.title}. Up to 32 people can join a group call.</p>
        <div className="mt-4 max-h-72 overflow-y-auto">{groupDraft.members.filter(person => person.id !== me.id).map(person => <label key={person.id} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-[#f4f6f4]"><input type="checkbox" checked={selectedInvitees.includes(person.id)} onChange={event => setSelectedInvitees(current => event.target.checked ? [...current, person.id].slice(0, 31) : current.filter(id => id !== person.id))}/><span>{person.name}</span></label>)}</div>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button disabled={busy || !selectedInvitees.length} onClick={() => void begin(groupDraft, selectedInvitees, draftMedia)} className="mt-4 w-full rounded-full bg-[#1daa61] px-4 py-3 font-medium text-white disabled:opacity-50">Call {selectedInvitees.length} {selectedInvitees.length === 1 ? 'person' : 'people'}</button>
      </div>
    </div>}
    {call && callHidden && !callPopup && call.status !== 'ended' && (myStatus === 'invited' || myStatus === 'joined') && <button type="button" onClick={openCallWindow} className="fixed bottom-5 right-5 z-[140] flex items-center gap-2 rounded-full bg-[#0b1419] px-5 py-3 text-white shadow-xl"><Phone size={18}/>Return to call</button>}
    {call && (!callHidden || callPopup) && call.status !== 'ended' && (myStatus === 'invited' || myStatus === 'joined') && createPortal(<div ref={callWindowRef} style={callPopup ? { position: 'fixed', inset: 0, margin: 0, width: '100%', height: '100%', borderRadius: 0 } : {
      ...(callPosition ? { left: callPosition.x, top: callPosition.y, right: 'auto', bottom: 'auto', margin: 0 } : {}),
    }} className="fixed inset-0 z-[140] m-auto flex h-[min(720px,calc(100vh-24px))] w-[min(940px,calc(100vw-24px))] max-h-[100vh] max-w-[100vw] min-h-[240px] min-w-[280px] flex-col overflow-hidden rounded-xl border border-[#344149] bg-[#0b1419] p-[10px] text-white shadow-2xl" role="dialog" aria-label={call.mediaType === 'video' ? 'Video call' : 'Voice call'} aria-modal={false}>
      <div
        className="relative flex h-10 shrink-0 items-center justify-between gap-3 text-sm touch-none select-none cursor-default"
        onPointerDown={event => {
          if (callPopup || event.button !== 0 || (event.target as HTMLElement).closest('button')) return
          const rect = callWindowRef.current?.getBoundingClientRect()
          if (!rect) return
          dragOffset.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          if (!dragOffset.current) return
          const rect = callWindowRef.current?.getBoundingClientRect()
          if (!rect) return
          setCallPosition({
            x: Math.max(0, Math.min(event.clientX - dragOffset.current.x, window.innerWidth - rect.width)),
            y: Math.max(0, Math.min(event.clientY - dragOffset.current.y, window.innerHeight - rect.height)),
          })
        }}
        onPointerUp={event => {
          if (!dragOffset.current) return
          dragOffset.current = null
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onPointerCancel={() => { dragOffset.current = null }}
      >
        <span className="flex min-w-0 items-center gap-2 pl-1">
          <Image src={goChatGlobe} alt="" width={24} height={24} className="size-6 shrink-0 rounded-full"/>
          <span className="truncate">GoChat</span>
        </span>
        <span className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap text-[#b4bdc0] max-sm:hidden"><Lock size={13}/>{call.mediaType === 'video' ? 'Encrypted video' : 'Encrypted audio'}</span>
      </div>
      <div className="relative flex min-h-0 flex-1 gap-2 overflow-hidden">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-auto rounded-xl bg-[#11191d] text-center">
        {participantNotices.length > 0 && <div role="status" aria-live="polite" aria-atomic="false" className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col items-center gap-2">
          {participantNotices.slice(0, 1).map(notice => <ParticipantNoticeItem key={notice.key} notice={notice} dismiss={dismissParticipantNotice}/>)}
        </div>}
        {expandedCall && raisedHands.length > 0 && <button aria-label="View raised hands" aria-expanded={handsPanel}
          onClick={() => { setHandsPanel(value => !value); setAddPeople(false) }}
          className="absolute left-3 top-3 z-10 flex cursor-pointer items-center gap-2 rounded-full bg-[#273239] px-3 py-2 text-sm text-white hover:bg-[#344149]">
          <Hand size={16} className="text-[#f4ca75]"/>{raisedHands.length} {raisedHands.length === 1 ? 'hand' : 'hands'} raised
        </button>}
        {myStatus === 'joined' && screenOwner && screenStreams[screenOwner] ? <>
          <div className="flex h-full w-full flex-col gap-2 p-2">
            <div className="flex min-h-0 flex-1 flex-col gap-2">
            {Object.entries(screenStreams).filter(([id]) => id === screenOwner).map(([id, stream]) => <div key={id} className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black">
              <CallVideo stream={stream} muted contain remoteTrack={screenTracks.current.get(id)}/>
              <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-3 py-1 text-sm text-white">
                {id === me.id ? 'You are sharing' : `${call.participants.find(person => person.id === id)?.name ?? 'Participant'} is sharing`}
              </span>
              {id === me.id && <button type="button" onClick={() => void stopScreen()}
                className="absolute right-2 top-2 cursor-pointer rounded-full bg-[#d93935] px-4 py-2 text-sm font-medium text-white hover:bg-[#bd302d]">
                Stop sharing
              </button>}
            </div>)}
            </div>
            {call.mediaType === 'voice' && <div aria-label="Call participants" className="flex shrink-0 gap-2 overflow-x-auto">
              {joined.map(person => <div key={person.id} className="flex h-20 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-lg bg-[#20292d]">
                <div className="flex size-10 items-center justify-center overflow-hidden rounded-full bg-[#344149] text-lg text-white">
                  {person.avatar ? <Image src={person.avatar} alt="" width={40} height={40} unoptimized className="size-full object-cover"/> : person.name.charAt(0).toUpperCase()}
                </div>
                <span className="max-w-full truncate px-2 text-xs text-white">{person.id === me.id ? 'You' : person.name}</span>
              </div>)}
            </div>}
          </div>
        </> : expandedCall ? <>
          <div className="flex max-w-[900px] flex-wrap justify-center gap-5">{joined.map(person => <div key={person.id} className="flex w-36 flex-col items-center gap-2"><div className="flex size-[112px] items-center justify-center overflow-hidden rounded-full bg-[#344149] text-4xl text-white">{person.avatar ? <Image src={person.avatar} alt="" width={112} height={112} unoptimized className="size-full object-cover"/> : person.name.charAt(0).toUpperCase()}</div>{raisedHands.some(hand => hand.id === person.id) && <span className="flex items-center gap-1 text-xs text-[#f4ca75]"><Hand size={14}/>Hand raised</span>}<span className="w-full truncate text-white">{person.id === me.id ? 'You' : person.name}</span><span className="text-xs text-[#aeb8bd]">{peerStates[person.id] === 'failed' ? 'Reconnecting…' : ''}</span></div>)}</div>
          {call.kind === 'group' && <div className="mt-6 text-2xl text-white">{name}</div>}
          <p className="mt-3 text-[#b4bdc0]">{durationLabel(call.startedAt, tick)}</p>
        </> : <>
          {call.participants.filter(person => person.id !== me.id).slice(0, 1).map(person => <div key={person.id} className="flex flex-col items-center">
            <div className="flex size-[120px] items-center justify-center overflow-hidden rounded-full bg-[#344149] text-4xl text-white">{person.avatar ? <Image src={person.avatar} alt="" width={120} height={120} unoptimized className="size-full object-cover"/> : person.name.charAt(0).toUpperCase()}</div>
            <div className="mt-5 max-w-[80vw] truncate text-[28px] font-normal leading-tight text-white">{person.name}</div>
          </div>)}
          {call.startedAt && <div aria-hidden="true" className="mt-5 h-1 w-20 rounded-full bg-[radial-gradient(circle,#28c76f_1px,transparent_1.5px)] bg-[length:6px_4px]" />}
          <p className="mt-5 text-xl text-[#b4bdc0]">{myStatus === 'invited' ? `Incoming ${call.mediaType === 'video' ? 'video' : 'voice'} call` : durationLabel(call.startedAt, tick)}</p>
        </>}
        {connection && connection !== 'Connecting…' && <p role="status" className="mt-4 text-sm text-[#f4ca75]">{connection}</p>}
        {error && <p role="alert" className="mt-4 max-w-lg px-4 text-sm text-[#ffadad]">{error}</p>}
        {reaction && <div role="status" aria-label="Call reaction" className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-[#273239] px-4 py-2 text-3xl shadow-lg">{reaction}</div>}
        {handsPanel && expandedCall && <aside aria-label="Raised hands" className="absolute inset-y-0 right-0 z-20 flex w-[min(280px,100%)] flex-col rounded-xl bg-[#20292d] p-3 text-left text-white shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold">Raised hands ({raisedHands.length})</h3>
            <button aria-label="Close raised hands" onClick={() => setHandsPanel(false)} className="cursor-pointer rounded-full p-2 hover:bg-white/10"><X size={18}/></button>
          </div>
          <div className="min-h-0 overflow-y-auto">
            {raisedHands.map((hand, index) => {
              const person = joined.find(item => item.id === hand.id)
              if (!person) return null
              return <div key={hand.id} className="flex items-center gap-2 rounded-lg px-2 py-2">
                <span className="flex size-7 items-center justify-center rounded-full bg-[#344149] text-sm">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{hand.id === me.id ? 'You' : person.name}</span>
                {hand.id === me.id
                  ? <button disabled={handBusy} onClick={() => void setHand(false)} className="cursor-pointer text-sm text-[#27c27d]">Lower</button>
                  : <Hand size={16} className="text-[#f4ca75]"/>}
              </div>
            })}
          </div>
        </aside>}
      </div>
        {addPeople && <aside className="gochat-call-add-people absolute inset-y-0 right-0 z-10 flex w-[min(320px,100%)] shrink-0 flex-col rounded-xl bg-[#11191d] p-3 text-left text-white sm:static sm:w-[clamp(230px,26%,320px)]">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 whitespace-nowrap text-base font-semibold" style={{ color: '#f1f4f5' }}>Add people</h3>
            <span className="text-sm text-[#aeb8bd]">{peopleSelection.length}/{remainingSlots}</span>
            <button aria-label="Close add people" onClick={() => setAddPeople(false)} className="ml-auto cursor-pointer rounded-full p-2 hover:bg-white/10"><X size={20}/></button>
          </div>
          <input aria-label="Search people" placeholder="Search" value={peopleSearch} onChange={event => setPeopleSearch(event.target.value)} className="mt-3 rounded-md border border-white/20 bg-[#202629] px-2 py-2 text-sm text-white placeholder:text-[#b4bdc0] outline-none focus:border-[#1daa61]"/>
          <div className="gochat-call-people-list mt-3 min-h-0 flex-1 overflow-y-auto">
            {contactsLoading && <p className="py-4 text-sm text-[#b4bdc0]">Loading contacts…</p>}
            {contactsError && <p role="alert" className="py-4 text-sm text-[#ffadad]">{contactsError}</p>}
            {!contactsLoading && !contactsError && [
              { title: 'Frequently contacted', people: frequent },
              { title: peopleSearch.trim() ? 'Search results' : 'All contacts', people: otherContacts },
            ].filter(section => section.people.length > 0).map(section => <section key={section.title}>
            <p className="mb-2 mt-3 text-sm text-[#b4bdc0]">{section.title}</p>
            {section.people.map(person => {
              const alreadyAdded = call.participants.some(participant => participant.id === person.id && ['joined', 'invited'].includes(participant.status))
              const disabled = alreadyAdded || (!peopleSelection.includes(person.id) && peopleSelection.length >= remainingSlots)
              return <label key={person.id} className={`flex min-h-12 items-center gap-2 rounded-lg px-1 py-1 ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-white/10'}`}>
              <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#344149] text-sm text-white">{person.avatar ? <Image src={person.avatar} alt="" width={36} height={36} unoptimized className="size-full object-cover"/> : person.name.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-white">{person.name}</span>{alreadyAdded && <span className="block text-xs text-[#b4bdc0]">Already added to the call</span>}</span>
              <span className="relative mr-1 flex size-4 shrink-0 items-center justify-center">
                <input type="checkbox" disabled={disabled} checked={alreadyAdded || peopleSelection.includes(person.id)} onChange={event => setPeopleSelection(current => event.target.checked ? [...current, person.id] : current.filter(id => id !== person.id))} className="peer size-4 cursor-pointer appearance-none rounded border border-[#66747b] bg-[#2b3337] checked:border-[#1daa61] checked:bg-[#1daa61] focus-visible:outline-2 focus-visible:outline-white"/>
                <Check size={12} className="pointer-events-none absolute hidden text-white peer-checked:block"/>
              </span>
            </label>})}
            </section>)}
            {!contactsLoading && !contactsError && !available.length && <p className="py-4 text-sm text-[#b4bdc0]">No matching contacts available.</p>}
          </div>
          {peopleSelection.length > 0 && <button className="mt-3 cursor-pointer rounded-full bg-[#1daa61] px-5 py-2 font-medium text-white disabled:opacity-50" disabled={busy} onClick={async () => {
            setBusy(true)
            const results = await Promise.all(peopleSelection.map(async id => ({ id,
              result: await Promise.resolve(client.rpc('chat_call_invite', { p_call_id: call.id, p_profile_id: id }))
                .catch(failure => ({ error: { message: callError(failure) } })),
            })))
            const failed = results.filter(item => item.result.error)
            setPeopleSelection(failed.map(item => item.id))
            if (failed.length) { setError(failed[0].result.error!.message); setBusy(false); void refresh(); return }
            setBusy(false); setAddPeople(false); setPeopleSearch(''); void refresh()
          }}>Invite</button>}
        </aside>}
      </div>
      <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 py-3">
        {myStatus === 'invited' ? <><button disabled={busy} onClick={() => void act('decline')} className="rounded-full bg-[#d93935] px-6 py-3">Decline</button><button disabled={busy} onClick={() => void act('join')} className="rounded-full bg-[#1daa61] px-6 py-3">{busy ? 'Joining…' : 'Accept'}</button></> : <>
          <div className="flex items-center gap-1">
          <div ref={deviceMenuRef} className="relative flex items-center rounded-full bg-[#242c30] text-white">
            <button title={muted ? 'Unmute microphone' : 'Mute microphone'} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} onClick={() => setMuted(value => !value)} className="flex h-12 w-11 cursor-pointer items-center justify-center rounded-l-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">{muted ? <MicOff size={21}/> : <Mic size={21}/>}</button>
            <button title="Audio devices" aria-label="Audio devices" aria-expanded={deviceMenu} onClick={() => setDeviceMenu(value => !value)} className="flex h-12 w-8 cursor-pointer items-center justify-center rounded-r-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"><ChevronDown size={17}/></button>
            {deviceMenu && <div className="absolute bottom-full left-0 z-20 mb-2 w-64 max-w-[70vw] rounded-xl border border-white/15 bg-[#242c30] p-2 text-left shadow-xl">
              <div className="mb-2 flex gap-1 rounded-lg bg-black/15 p-1">
                {(['audioinput', 'audiooutput'] as const).map(kind => <button key={kind} onClick={() => setDeviceTab(kind)} className={`flex-1 cursor-pointer rounded-md px-2 py-1.5 text-sm ${deviceTab === kind ? 'bg-white/15 text-white' : 'text-[#b4bdc0] hover:bg-white/10'}`}>{kind === 'audioinput' ? 'Microphone' : 'Speaker'}</button>)}
              </div>
              <div className="max-h-48 overflow-y-auto">
                {deviceTab === 'audiooutput' && <button onClick={() => setSpeakerMuted(value => !value)} className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10">{speakerMuted ? 'Enable speaker' : 'Mute speaker'}</button>}
                {devices.filter(device => device.kind === deviceTab).map((device, index) => {
                  const selected = (deviceTab === 'audioinput' ? microphoneId : speakerId) === device.deviceId
                  return <button key={device.deviceId || index} title={device.label} onClick={() => {
                    if (deviceTab === 'audioinput') void changeMicrophone(device.deviceId)
                    else { setSpeakerId(device.deviceId); setDeviceMenu(false) }
                  }} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10">
                    <span className="min-w-0 flex-1 truncate">{device.label || `${deviceTab === 'audioinput' ? 'Microphone' : 'Speaker'} ${index + 1}`}</span>{selected && <Check size={16} className="shrink-0 text-[#27c27d]"/>}
                  </button>
                })}
                {!devices.some(device => device.kind === deviceTab) && <p className="px-3 py-2 text-sm text-[#b4bdc0]">No devices available</p>}
              </div>
            </div>}
          </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1">
          {call.mediaType === 'voice' && <button type="button" disabled={screenBusy || (!!screenOwner && !sharingScreen)}
            title={sharingScreen ? 'Stop sharing screen' : screenOwner ? 'Another participant is sharing' : 'Share screen'}
            aria-label={sharingScreen ? 'Stop sharing screen' : screenOwner ? 'Another participant is sharing' : 'Share screen'}
            aria-pressed={sharingScreen} onClick={() => void toggleScreen()}
            className={`cursor-pointer rounded-xl p-3 text-white hover:bg-white/10 disabled:opacity-50 ${sharingScreen ? 'bg-[#1daa61]' : ''}`}>
            {sharingScreen ? <ScreenShareOff/> : <ScreenShare/>}
          </button>}
          <div ref={reactionPickerRef} className="relative">
            <button title="React" aria-label="React" aria-expanded={reactionPicker} onClick={() => setReactionPicker(value => !value)} className="cursor-pointer rounded-xl p-3 hover:bg-white/10"><Smile/></button>
            {reactionPicker && <div className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 gap-1 rounded-full bg-[#273239] p-2 shadow-xl">
              {callEmojis.map(emoji => <button key={emoji} aria-label={`React ${emoji}`} className="cursor-pointer rounded-full p-1 text-2xl hover:scale-110 hover:bg-white/10" onClick={async () => {
                const result = await client.rpc('chat_call_react', { p_call_id: call.id, p_emoji: emoji })
                setReactionPicker(false)
                if (result.error) { setError(result.error.message); return }
                setReaction(emoji)
                if (reactionTimer.current) window.clearTimeout(reactionTimer.current)
                reactionTimer.current = window.setTimeout(() => setReaction(''), 2500)
              }}>{emoji}</button>)}
              {expandedCall && myStatus === 'joined' && <button disabled={handBusy}
                aria-label={myHandRaised ? 'Lower hand' : 'Raise hand'}
                onClick={() => void setHand(!myHandRaised)}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-l border-white/20 px-2 py-1 text-sm hover:bg-white/10">
                <Hand size={20} className="text-[#f4ca75]"/>{myHandRaised ? 'Lower' : 'Raise'}
              </button>}
            </div>}
          </div>
          <button title="Add people" aria-label="Add people" aria-expanded={addPeople} onClick={() => { setAddPeople(value => !value); setDeviceMenu(false); setReactionPicker(false) }} className={`cursor-pointer rounded-xl p-3 hover:bg-white/10 ${addPeople ? 'bg-white/10' : ''}`}><UserPlus/></button>
          <button title="Open chat" aria-label="Open chat" onClick={() => { openChat(call.conversationId); if (callPopup) { hideOnPopupClose.current = true; callPopup.close(); window.focus() } else setCallHidden(true) }} className="cursor-pointer rounded-xl p-3 hover:bg-white/10"><MessageSquare/></button>
          </div>
          <button title="Leave call" aria-label="Leave call" disabled={busy} onClick={() => void act('leave')} className="flex h-12 w-[76px] cursor-pointer items-center justify-center rounded-full bg-[#d93935] text-white hover:bg-[#bd302d]"><HangUpIcon/></button>
        </>}
      </div>
    </div>, callPopup?.document.body ?? document.body)}
    {!call && error && !groupDraft && <div role="alert" className="fixed bottom-5 right-5 z-[150] max-w-sm rounded-xl bg-[#263238] px-4 py-3 text-sm text-white shadow-xl">{error}<button aria-label="Dismiss" onClick={() => setError(null)} className="ml-3 align-middle"><X size={16}/></button></div>}
  </>, document.body)
})
