export type ScreenSignal = {
  type: 'screen-offer' | 'screen-answer' | 'screen-candidate' | 'screen-stop'
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
  presenter?: boolean
}

type Link = { pc: RTCPeerConnection; candidates: RTCIceCandidateInit[]; queue: Promise<void> }

// Separate one-way connections avoid renegotiating the microphone mesh.
export class MeshScreenShare {
  private links = new Map<string, Link>()
  private closed = false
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
    const wanted = new Set(ids.map(id => 'out:' + id))
    for (const key of this.links.keys()) {
      if (key.startsWith('out:') && (!stream || !wanted.has(key))) this.closeLink(key)
    }
    if (!stream || this.closed) return
    await Promise.all(ids.map(async id => {
      if (this.links.has('out:' + id)) return
      const link = this.link(id, true)
      try {
        for (const track of stream.getVideoTracks()) link.pc.addTrack(track, stream)
        await link.pc.setLocalDescription(await link.pc.createOffer())
        await this.send(id, { type: 'screen-offer', sdp: link.pc.localDescription!.toJSON() })
      } catch { this.closeLink('out:' + id); this.onError() }
    }))
  }

  async receive(id: string, signal: ScreenSignal) {
    if (this.closed) return
    if (signal.type === 'screen-stop') { this.closeLink('in:' + id); this.onStream(id, null); return }
    const outgoing = signal.type === 'screen-answer' || (signal.type === 'screen-candidate' && !signal.presenter)
    const link = this.link(id, outgoing)
    const operation = link.queue.then(async () => {
      if (signal.type === 'screen-candidate' && signal.candidate) {
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(signal.candidate)
        else link.candidates.push(signal.candidate)
      } else if (signal.sdp) {
        await link.pc.setRemoteDescription(signal.sdp)
        for (const candidate of link.candidates.splice(0)) await link.pc.addIceCandidate(candidate)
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
    const ids = [...this.links.keys()].filter(key => key.startsWith('out:')).map(key => key.slice(4))
    for (const id of ids) this.closeLink('out:' + id)
    await Promise.all(ids.map(id => this.send(id, { type: 'screen-stop' }).catch(() => undefined)))
  }

  prune(ids: string[]) {
    const allowed = new Set(ids)
    for (const key of this.links.keys()) if (!allowed.has(key.slice(key.indexOf(':') + 1))) {
      if (key.startsWith('in:')) this.onStream(key.slice(3), null)
      this.closeLink(key)
    }
  }
  private closeLink(key: string) { this.links.get(key)?.pc.close(); this.links.delete(key) }
  close() { this.closed = true; for (const key of this.links.keys()) this.closeLink(key) }
}
