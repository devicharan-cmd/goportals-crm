'use client'

import { goChatPickerTypes, type GoChatUploadMode } from './files'

type FilePickerWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean
    excludeAcceptAllOption: boolean
    types: ReturnType<typeof goChatPickerTypes>
  }) => Promise<{ getFile: () => Promise<File> }[]>
}

export async function pickGoChatFiles(
  mode: GoChatUploadMode,
  fallback: HTMLInputElement | null,
  onFiles: (files: File[]) => void,
) {
  const picker = (window as FilePickerWindow).showOpenFilePicker
  if (!picker) { fallback?.click(); return }
  try {
    const handles = await picker.call(window, { multiple: true, excludeAcceptAllOption: true, types: goChatPickerTypes(mode) })
    onFiles(await Promise.all(handles.map(handle => handle.getFile())))
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    fallback?.click()
  }
}
