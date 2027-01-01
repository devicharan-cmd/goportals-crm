import { ScreenSharePresets } from 'livekit-client'

export type ScreenSignal = {
  type: 'screen-offer' | 'screen-answer' | 'screen-candidate' | 'screen-stop'
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
  presenter?: boolean
}

// Favor readable text over motion when the connection is constrained.
export const SCREEN_MAX_BITRATE = 5_000_000
export const SCREEN_FRAME_RATE = 20
export const screenPublishOptions = {
  screenShareEncoding: { maxBitrate: SCREEN_MAX_BITRATE, maxFramerate: SCREEN_FRAME_RATE },
  screenShareSimulcastLayers: [ScreenSharePresets.h360fps15, ScreenSharePresets.h720fps15],
  degradationPreference: 'balanced' as const,
  simulcast: true,
}

type Link = { pc: RTCPeerConnection; candidates: RTCIceCandidateInit[]; queue: Promise<void>; qualityTimer?: number }

// Each mesh receiver has its own connection and can need a different quality.
function adaptScreenSender(link: Link, sender: RTCRtpSender, sourceHeight: number) {
  const heights = [480, 720, 1080]
  const bitrates = [900_000, 2_500_000, SCREEN_MAX_BITRATE]
  const rates = [10, 15, SCREEN_FRAME_RATE]
  let level = 1
  let bad = 0
  let good = 0
  let updating = false
  const apply = async () => {
    const params = sender.getParameters()
    if (!params.encodings?.length) return
    params.encodings[0].scaleResolutionDownBy = Math.max(1, sourceHeight / heights[level])
    params.encodings[0].maxBitrate = bitrates[level]
    params.encodings[0].maxFramerate = rates[level]
    params.degradationPreference = 'balanced'
    await sender.setParameters(params)
  }
  void apply().catch(() => undefined)
  link.qualityTimer = window.setInterval(() => {
    if (updating || link.pc.connectionState !== 'connected') return
    updating = true
    void (async () => {
      const stats = await link.pc.getStats()
      let bandwidth: number | undefined
      let loss = 0
      stats.forEach(report => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && (report.nominated || report.selected) && typeof report.availableOutgoingBitrate === 'number') bandwidth = report.availableOutgoingBitrate
        if (report.type === 'remote-inbound-rtp' && typeof report.fractionLost === 'number') loss = Math.max(loss, report.fractionLost)
      })
      if (bandwidth === undefined && !loss) return
      const target = bandwidth === undefined ? level : bandwidth < 1_500_000 ? 0 : bandwidth < 3_500_000 ? 1 : 2
      bad = target < level || loss >= 0.08 ? bad + 1 : 0
      good = target > level && loss < 0.03 ? good + 1 : 0
      const next = bad >= 2 ? Math.max(0, level - 1) : good >= 5 ? Math.min(2, level + 1) : level
      if (next !== level) {
        const previous = level
        level = next
        try { await apply(); bad = 0; good = 0 } catch { level = previous }
      }
    })().catch(() => undefined).finally(() => { updating = false })
  }, 3000)
}

// Separate one-way connections avoid renegotiating the microphone mesh.
export class MeshScreenShare {
  private links = new Map<string, Link>()
  private closed = false
  private outgoing: { stream: MediaStream; ids: string[] } | null = null
  private retries = new Map<string, number>()
  constructor(
    private iceServers: RTCIceServer[],
    private send: (id: string, signal: ScreenSignal) => Promise<void>,
    private onStream: (id: string, stream: MediaStream | null) => void,
    private onError: () => void,
  ) {}

  private link(id: string, outgoing: boolean): Link {
    const key = (outgoing ? 'out:' : 'in:') + id
    const existing = this.links.get(key)
    if (existing) return existing
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' })
    const link = { pc, candidates: [], queue: Promise.resolve() } as Link
    this.links.set(key, link)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed' || this.links.get(key) !== link) return
      this.closeLink(key)
      if (outgoing) this.retry(id)
    }
    pc.onicecandidate = event => {
      if (event.candidate && !this.closed) void this.send(id, { type: 'screen-candidate', candidate: event.candidate.toJSON(), presenter: outgoing }).catch(() => this.onError())
    }
    pc.ontrack = event => {
      if (!outgoing && event.track.kind === 'video') {
        this.onStream(id, new MediaStream([event.track]))
        event.track.onended = () => {
          if (this.links.get(key) === link) { this.closeLink(key); this.onStream(id, null) }
        }
      }
    }
    return link
  }

  async sync(stream: MediaStream | null, ids: string[]) {
    this.outgoing = stream ? { stream, ids: [...ids] } : null
    const wanted = new Set(ids.map(id => 'out:' + id))
    for (const key of this.links.keys()) {
      if (key.startsWith('out:') && (!stream || !wanted.has(key))) this.closeLink(key)
    }
    if (!stream || this.closed) return
    await Promise.all(ids.map(async id => {
      if (this.links.has('out:' + id)) return
      const link = this.link(id, true)
      try {
        for (const track of stream.getVideoTracks()) {
          const sender = link.pc.addTransceiver(track, {
            direction: 'sendonly', streams: [stream],
            sendEncodings: [{ maxBitrate: 2_500_000, maxFramerate: 15, scaleResolutionDownBy: Math.max(1, (track.getSettings().height || 1080) / 720) }],
          }).sender
          adaptScreenSender(link, sender, track.getSettings().height || 1080)
        }
        await link.pc.setLocalDescription(await link.pc.createOffer())
        await this.send(id, { type: 'screen-offer', sdp: link.pc.localDescription!.toJSON() })
      } catch { this.closeLink('out:' + id); this.retry(id) }
    }))
  }

  private retry(id: string) {
    if (this.closed || !this.outgoing?.ids.includes(id) || this.retries.has(id)) return
    const timer = window.setTimeout(() => {
      this.retries.delete(id)
      if (this.outgoing && !this.closed) void this.sync(this.outgoing.stream, this.outgoing.ids)
    }, 1500)
    this.retries.set(id, timer)
  }

  async receive(id: string, signal: ScreenSignal) {
    if (this.closed) return
    if (signal.type === 'screen-stop') { this.closeLink('in:' + id); this.onStream(id, null); return }
    const outgoing = signal.type === 'screen-answer' || (signal.type === 'screen-candidate' && !signal.presenter)
    const link = this.link(id, outgoing)
    const operation = link.queue.then(async () => {
      if (signal.type === 'screen-candidate' && signal.candidate) {
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(signal.candidate).catch(() => undefined)
        else link.candidates.push(signal.candidate)
      } else if (signal.sdp) {
        await link.pc.setRemoteDescription(signal.sdp)
        for (const candidate of link.candidates.splice(0)) await link.pc.addIceCandidate(candidate).catch(() => undefined)
        if (signal.type === 'screen-offer') {
          await link.pc.setLocalDescription(await link.pc.createAnswer())
          await this.send(id, { type: 'screen-answer', sdp: link.pc.localDescription!.toJSON() })
        }
      }
    })
    link.queue = operation.catch(() => this.onError())
    await operation
  }

  async stop() {
    this.outgoing = null
    this.retries.forEach(timer => window.clearTimeout(timer))
    this.retries.clear()
    const ids = [...this.links.keys()].filter(key => key.startsWith('out:')).map(key => key.slice(4))
    for (const id of ids) this.closeLink('out:' + id)
    await Promise.all(ids.map(id => this.send(id, { type: 'screen-stop' }).catch(() => undefined)))
  }

  prune(ids: string[]) {
    const allowed = new Set(ids)
    if (this.outgoing) this.outgoing.ids = this.outgoing.ids.filter(id => allowed.has(id))
    for (const key of this.links.keys()) if (!allowed.has(key.slice(key.indexOf(':') + 1))) {
      if (key.startsWith('in:')) this.onStream(key.slice(3), null)
      this.closeLink(key)
    }
  }
  private closeLink(key: string) {
    const link = this.links.get(key)
    if (link?.qualityTimer !== undefined) window.clearInterval(link.qualityTimer)
    link?.pc.close()
    this.links.delete(key)
  }
  close() {
    this.closed = true
    this.outgoing = null
    this.retries.forEach(timer => window.clearTimeout(timer))
    this.retries.clear()
    for (const key of this.links.keys()) this.closeLink(key)
  }
}
