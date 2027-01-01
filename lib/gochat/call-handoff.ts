export const GOCHAT_MESH_LIMIT = 6
export const GOCHAT_ROOM_LIMIT = 32

export function initialCallTransport(inviteeCount: number): 'mesh' | 'room' {
  return inviteeCount + 1 <= GOCHAT_MESH_LIMIT ? 'mesh' : 'room'
}

export function roomHandoffReady(
  published: boolean,
  joinedRemoteIds: readonly string[],
  subscribedAudioIds: ReadonlySet<string>
): boolean {
  return published && joinedRemoteIds.every(id => subscribedAudioIds.has(id))
}
