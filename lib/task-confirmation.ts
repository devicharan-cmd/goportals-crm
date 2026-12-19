export type TaskSaveKind = 'created' | 'scheduled' | 'mixed'

// Call only after every requested write has been acknowledged by the server.
export function notifyTaskSaved(kind: TaskSaveKind, count = 1) {
  window.dispatchEvent(new CustomEvent('gp:task-saved', { detail: { kind, count } }))
}
