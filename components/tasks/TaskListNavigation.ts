'use client'

type TaskListNavigationOrigin = { taskId: string }

let lastTaskListNavigation: TaskListNavigationOrigin | null = null

export function rememberTaskListNavigation(taskId: string) {
  lastTaskListNavigation = { taskId }
}

export function consumeTaskListNavigation(taskId: string) {
  if (lastTaskListNavigation?.taskId !== taskId) return false
  lastTaskListNavigation = null
  return true
}
