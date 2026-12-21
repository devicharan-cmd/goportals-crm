export type GoChatReadState = { conversationId: string; phase: 'pending' | 'settled' }

export function notifyGoChatReadState(detail: GoChatReadState) {
  window.dispatchEvent(new CustomEvent<GoChatReadState>('gochat-read-state', { detail }))
}
