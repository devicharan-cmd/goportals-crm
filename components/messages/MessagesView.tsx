'use client'
import { TbPinned } from 'react-icons/tb'
import { TbUserPlus, TbVideo, TbPhone, TbLock } from 'react-icons/tb'
import { LuPaperclip } from 'react-icons/lu'

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AtSign, Ban, Camera, CircleMinus, Download, Trash2, LogOut, Check, Clock, FileText, Image as ImageIcon, MessageSquare, Search, Send, Smile, SquarePen, X, List, ChevronDown, ChevronRight, Palette } from 'lucide-react'
import { exportChatArchive } from '@/lib/gochat/export-chat'
import { GoChatExportDialog } from './GoChatExportDialog'
import { ChatAvatar } from '@/components/messages/ChatAvatar'
import { GoChatProfilePhoto } from '@/components/messages/GoChatProfilePhoto'
import { GoChatMentionPicker } from './GoChatMentionPicker'
import { mentionOffset, trimMentionText, updateMentionOffsets, type GoChatMention } from '@/lib/gochat/mentions'
import { GoChatFileForwardPicker, type FileForwardRecipient } from './GoChatFileForwardPicker'
import { GoChatForwardIcon } from './GoChatMenuIcon'
import { GoChatConversationHeader } from '@/components/messages/GoChatConversationHeader'
import { useGoChatCalls } from '@/components/messages/GoChatCallProvider'
import { CallHistoryCard, CallHistoryIcon, callDuration, parseCallHistory } from './GoChatCallHistory'
import { GoChatCallDetails, GoChatCallsList, type GoChatHistoryEntry } from './GoChatCallsView'
import { GoChatMenuDialog } from './GoChatMenuDialog'
import { GoChatExitGroupDialog } from './GoChatExitGroupDialog'
import { GoChatClearChatDialog } from './GoChatClearChatDialog'
import { GoChatDeleteChatDialog } from './GoChatDeleteChatDialog'
import { createClient } from '@/lib/supabase/client'
import { NewChatPanel } from '@/components/messages/NewChatPanel'
import { GoChatInboxSkeleton } from '@/components/messages/GoChatSkeleton'
import { ChatPanelTransition } from '@/components/messages/ChatPanelTransition'
import { AttachmentMenuIcon } from '@/components/messages/AttachmentMenuIcon'
import { GoChatPollComposer } from '@/components/messages/GoChatPollComposer'
import { DoubleCheck, GoChatMessageBubble } from '@/components/messages/GoChatMessageBubble'
import { GoChatMessageInfo, type Recipient } from './GoChatMessageInfo'
import { GoChatQuotedMessage } from './GoChatQuotedMessage'
import { GoChatPinBanner, GoChatPinDialog, type MessagePin, type PinDuration } from './GoChatPins'
import { GoChatGroupPermissions } from './GoChatGroupPermissions'
import { GoChatGroupNameDialog } from './GoChatGroupNameDialog'
import { GoChatAddMembersDialog, GoChatShareHistoryDialog } from './GoChatAddMembersDialog'
import { GoChatManageMembers, GoChatMemberContactInfo, type GoChatManagedMember } from './GoChatManageMembers'
import { GoChatNotificationPreview, GoChatSharedContent } from './GoChatSharedContent'
import { goChatReferenceFont } from './gochat-reference-font'
import { GoChatComposerInput, composerSelection, insertComposerText } from './GoChatComposerInput'
import { GoChatLinkPreview, useGoChatPreview } from './GoChatLinkPreview'
import { firstGoChatLink } from '@/lib/gochat/links'
import { useChatEvents } from '@/components/messages/useChatEvents'
import { getClientProfileImageUrls } from '@/lib/client-profile-image-cache'
import { showErrorToast, showGroupCreatedToast } from '@/lib/ui-toast'
import { chatOutbox, sendGoChatText, isPermanentTextError } from '@/lib/gochat/outbox'
import { fileOutbox, validateFileSelection, type FileEntry } from '@/lib/gochat/file-outbox'
import { describeGoChatSelection, type GoChatUploadMode } from '@/lib/gochat/files'
import { GoChatFileComposer } from './GoChatFileComposer'
import { GOCHAT_DOCUMENT_ACCEPT, GOCHAT_MEDIA_ACCEPT, goChatClipboardImages } from '@/lib/gochat/files'
import { pickGoChatFiles } from '@/lib/gochat/picker'
import { notifyGoChatReadState } from '@/lib/gochat/read-state'
import { GoChatEditorEmojiPicker } from './GoChatEditorEmojiPicker'
import { GoChatEmojiText } from './GoChatEmojiText'
import { ROLE_STYLES } from '@/lib/constants'
import { dateKeyInTimeZone } from '@/lib/utils'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import type { AppRole } from '@/types/database'

export type Person = { id: string; name: string; role: string; avatar: string | null; clientId?: string | null; companyName?: string | null; companyImageUrl?: string | null; admin?: boolean }
export type CreatableClient = { id: string; name: string; imagePath: string | null }
type Chat = { id: string; kind: 'direct' | 'group'; audience: 'staff' | 'client'; clientId: string | null; title: string; imagePath: string | null; creatorId: string; updatedAt: string; lastReadAt: string | null; pinnedAt: string | null; mutedUntil: string | null; members: Person[]; unread: number; reactionPreview?: { emoji: string; actorId: string; actorName: string; body: string; attachmentName?: string | null; kind: string; createdAt: string } | null; lastMessage: { body: string; kind: string; senderId?: string | null; senderName?: string | null; createdAt: string; deletedAt?: string | null } | null }
export type Message = { id: string; senderId: string | null; senderName: string | null; senderRole?: string; kind: string; body: string; mentions?: GoChatMention[]; linkPreviewDisabled?: boolean; replyTo: string | null; createdAt: string; deletedAt: string | null; editedAt?: string | null; attachmentPath?: string | null; attachmentName?: string | null; attachmentType?: string | null; attachmentSize?: number | null; attachmentThumbnail?: string | null; attachmentPageCount?: number | null; forwardedFrom?: string | null; forwardCount?: number; delivery?: 'sending' | 'failed'; localFile?: File; filePhase?: 'waiting' | 'failed' | 'hashing' | 'uploading' | 'verifying'; privateGroup?: string; reactions?: { emoji: string; profileId: string }[]; pollOptions?: { id: string; label: string; votes: number; mine: boolean }[] }
type ChatDraft = { text: string; mentions: GoChatMention[]; dismissedPreview: string | null; reply: Message | null; editId: string | null; updatedAt: number }
function canForwardMessage(message: Message) {
  return !message.deletedAt && !message.delivery && ['text', 'image', 'video', 'document'].includes(message.kind)
}
type ReplyContext = { messageId: string; label: string; text: string }
type Filter = 'all' | 'unread' | 'team' | 'clients'
type MentionTarget = { message_id: string; created_at: string }
type Receipt = { recipients: number; delivered: number; read_count: number }

function mergeChatReceipts(current: Record<string, Receipt>, rows: (Receipt & { message_id: string })[]) {
  const next = { ...current }
  for (const row of rows) {
    const previous = next[row.message_id]
    if (!previous || row.recipients !== previous.recipients ||
      row.read_count >= previous.read_count && row.delivered >= previous.delivered) next[row.message_id] = row
  }
  return next
}

function reconcileReadChat(chat: Chat, readAt: string | undefined): Chat {
  if (!readAt) return chat
  const readTime = Date.parse(readAt)
  const serverReadTime = chat.lastReadAt ? Date.parse(chat.lastReadAt) : 0
  if (serverReadTime >= readTime) return chat
  return {
    ...chat,
    lastReadAt: readAt,
    unread: !chat.lastMessage || Date.parse(chat.lastMessage.createdAt) <= readTime ? 0 : chat.unread,
  }
}

const filters: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'unread', label: 'Unread' }, { key: 'team', label: 'Team' },
  { key: 'clients', label: 'Clients' },
]

const selectionBarClass = 'flex min-h-[62px] items-center bg-white pl-[15px] pr-4 text-[#0a0a0a]'
const selectionBarFont = { fontFamily: '"Roboto Variable", Roboto, "Helvetica Neue", Helvetica, sans-serif', fontWeight: 400, letterSpacing: 'normal' }

export function MessagesView({ me }: { me: { id: string; role: string; jobTitle: string | null } }) {
  const supabase = useMemo(() => createClient(), [])
  const audioCalls = useGoChatCalls()
  const [inboxLoading, setInboxLoading] = useState(true)
  const [chats, setChats] = useState<Chat[]>([])
  const [directory, setDirectory] = useState<Person[]>([])
  const [creatableClients, setCreatableClients] = useState<CreatableClient[]>([])
  const [companyImageUrls, setCompanyImageUrls] = useState<Record<string, string>>({})
  const [directoryCompanies, setDirectoryCompanies] = useState<Record<string, string>>({})
  const [messages, setMessages] = useState<Message[]>([])
  const [clearNotice, setClearNotice] = useState<{ id: string; before: string; due: number } | null>(null)
  const clearTimers = useRef(new Map<string, number>())
  const clearStorageKey = `gochat-pending-clear:${me.id}`
  function readPendingClears(): { id: string; before: string; due: number }[] {
    try { return JSON.parse(localStorage.getItem(clearStorageKey) || '[]') } catch { return [] }
  }
  function savePendingClears(items: ReturnType<typeof readPendingClears>) {
    try { localStorage.setItem(clearStorageKey, JSON.stringify(items)) } catch { /* The active timer still completes. */ }
  }
  function scheduleClear(item: { id: string; before: string; due: number }) {
    const previous = clearTimers.current.get(item.id)
    if (previous !== undefined) window.clearTimeout(previous)
    const timer = window.setTimeout(async () => {
      clearTimers.current.delete(item.id)
      const result = await supabase.rpc('chat_clear_personal', {
        p_conversation_id: item.id, p_before: item.before
      })
      savePendingClears(readPendingClears().filter(entry => entry.id !== item.id || entry.before !== item.before))
      setClearNotice(current => current?.id === item.id && current.before === item.before ? null : current)
      if (result.error) setError('Could not clear this chat. Please try again.')
      if (selectedRef.current === item.id) void fetchLatest(item.id)
      void loadInbox()
    }, Math.max(0, item.due - Date.now()))
    clearTimers.current.set(item.id, timer)
  }
  useEffect(() => {
    for (const item of readPendingClears()) scheduleClear(item)
    return () => {
      for (const timer of clearTimers.current.values()) window.clearTimeout(timer)
      clearTimers.current.clear()
    }
    // Recover pending clears after a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearStorageKey])
  function queuePersonalClear(id: string) {
    const item = { id, before: new Date().toISOString(), due: Date.now() + 5000 }
    savePendingClears([...readPendingClears().filter(entry => entry.id !== id), item])
    setClearNotice(item)
    scheduleClear(item)
    if (selectedRef.current === id) setMessages(current => current.filter(message =>
      Date.parse(message.createdAt) >= Date.parse(item.before)))
  }
  function undoPersonalClear() {
    if (!clearNotice) return
    const timer = clearTimers.current.get(clearNotice.id)
    if (timer !== undefined) window.clearTimeout(timer)
    clearTimers.current.delete(clearNotice.id)
    savePendingClears(readPendingClears().filter(entry => entry.id !== clearNotice.id || entry.before !== clearNotice.before))
    setClearNotice(null)
    if (selectedRef.current === clearNotice.id) void fetchLatest(clearNotice.id)
  }
  const [recentReactions, setRecentReactions] = useState<string[]>([])
  const [deleteSelection, setDeleteSelection] = useState<string[] | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [callHistoryConfirmId, setCallHistoryConfirmId] = useState<string | null>(null)
  const [callHistoryMedia, setCallHistoryMedia] = useState<'voice' | 'video'>('voice')
  const [callHistoryPerson, setCallHistoryPerson] = useState<{ id: string; name: string; avatar: string | null } | null>(null)
  const [callPicker, setCallPicker] = useState(false)
  const [callPickerSearch, setCallPickerSearch] = useState('')
  const [goChatView, setGoChatView] = useState<'chats' | 'calls'>('chats')
  const [selectedCallHistory, setSelectedCallHistory] = useState<GoChatHistoryEntry | null>(null)
  const [deletingSelection, setDeletingSelection] = useState(false)
  const messagesById = useMemo(() => new Map(messages.map(message => [message.id, message])), [messages])
  const [loadedConversation, setLoadedConversation] = useState<string | null>(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const applyDeletedMessages = useCallback((ids: string[]) => {
    if (!ids.length) return
    const deleted = new Set(ids)
    const stamp = new Date().toISOString()
    const redact = (message: Message): Message => deleted.has(message.id) ? {
      ...message, deletedAt: message.deletedAt ?? stamp, body: '', replyTo: null,
      attachmentPath: null, attachmentName: null, attachmentType: null, attachmentSize: null,
      attachmentThumbnail: null, attachmentPageCount: null, reactions: [], pollOptions: [],
    } : message
    setMessages(current => current.map(redact))
    setReplySources(current => Object.fromEntries(Object.entries(current).map(([id, message]) => [id, redact(message)])))
    setReply(current => current ? redact(current) : null)
  }, [])
  const [selected, setSelected] = useState<string | null>(null)
  const [pins, setPins] = useState<MessagePin[]>([])
  const [postingAllowed, setPostingAllowed] = useState<boolean | null>(null)
  const [groupSettingsAllowed, setGroupSettingsAllowed] = useState<boolean | null>(null)
  const [groupSettingsError, setGroupSettingsError] = useState<string | null>(null)
  const [pinPermissionsOpen, setPinPermissionsOpen] = useState(false)
  const [pinPermissionPending, setPinPermissionPending] = useState(false)
  const [pinDialog, setPinDialog] = useState<string | null>(null)
  const [jumpTarget, setJumpTarget] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const draftTextRef = useRef(draft)
  draftTextRef.current = draft
  const [dismissedPreview, setDismissedPreview] = useState<string | null>(null)
  const { url: draftLink, preview: draftPreview } = useGoChatPreview(draft)
  const [reply, setReply] = useState<Message | null>(null)
  const [replySources, setReplySources] = useState<Record<string, Message>>({})
  const replySourceFor = (message: Message) => message.replyTo
    ? messagesById.get(message.replyTo) ?? replySources[message.replyTo] : undefined
  const missingReplySources = useMemo(() => {
    const loaded = new Set(messages.map(message => message.id))
    return JSON.stringify([...new Set(messages.flatMap(message =>
      message.replyTo && !loaded.has(message.replyTo) && !message.deletedAt ? [message.replyTo] : []))].sort())
  }, [messages])
  const [privateReplies, setPrivateReplies] = useState<Record<string, ReplyContext>>({})
  const composerInput = useRef<HTMLDivElement>(null)
  const composerRange = useRef<readonly [number, number] | null>(null)
  const emojiTrigger = useRef<HTMLButtonElement>(null)
  const privateReplyRequests = useMemo(() => {
    const ids = new Set(messages.map(message => message.id))
    return JSON.stringify(messages.filter(message => !message.delivery && message.replyTo && !ids.has(message.replyTo)).map(message => message.id).sort())
  }, [messages])
  useEffect(() => {
    if (!selected) return
    const ids = JSON.parse(privateReplyRequests) as string[]
    if (!ids.length) return
    let live = true
    void supabase.rpc('chat_private_reply_context', { p_conversation_id: selected, p_message_ids: ids }).then(({ data, error }) => {
      if (!live || error) return
      const rows = (data ?? []) as ReplyContext[]
      setPrivateReplies(current => {
        const next = { ...current }
        for (const id of ids) delete next[id]
        for (const row of rows) next[row.messageId] = row
        return next
      })
    })
    return () => { live = false }
  }, [selected, privateReplyRequests, supabase])
  const [info, setInfo] = useState(false)
  const [messageInfoId, setMessageInfoId] = useState<string | null>(null)
  const closeMessageInfo = useCallback(() => {
    setMessageInfoId(null)
    if (messageInfoId) requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`[data-gochat-message-id="${CSS.escape(messageInfoId)}"] button[aria-label="Message actions"]`)?.focus({ preventScroll: true })
    })
  }, [messageInfoId])
  const [newPanel, setNewPanel] = useState<'chat' | 'group' | null>(null)
  const [groupStep, setGroupStep] = useState<'members' | 'details'>('members')
  const [groupAudience, setGroupAudience] = useState<'staff' | 'client'>('staff')
  const [groupClient, setGroupClient] = useState<string | null>(null)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupMembers, setGroupMembers] = useState<string[]>([])
  const [groupPhoto, setGroupPhoto] = useState<File | null>(null)
  const [clientGroupCandidates, setClientGroupCandidates] = useState<Person[]>([])
  const [menu, setMenu] = useState(false)
  const [menuDialog, setMenuDialog] = useState<'search' | 'theme' | null>(null)
  const [contactSearch, setContactSearch] = useState(false)
  const [exportChatId, setExportChatId] = useState<string | null>(null)
  const [exitGroup, setExitGroup] = useState<{ id: string; title: string } | null>(null)
  const [chatPrefs, setChatPrefs] = useState<{ themes: Record<string, string> }>({ themes: {} })
  const prefsKey = `gochat-display-prefs:${me.id}`
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(prefsKey) || '{}')
      setChatPrefs({ themes: saved.themes ?? {} })
      if ('lists' in saved) localStorage.setItem(prefsKey, JSON.stringify({ themes: saved.themes ?? {} }))
    } catch { /* Keep defaults if storage is unavailable. */ }
  }, [prefsKey])
  function saveChatPrefs(next: typeof chatPrefs) {
    setChatPrefs(next)
    try { localStorage.setItem(prefsKey, JSON.stringify(next)) } catch { setError('Could not save chat preferences on this device.') }
  }
  const [busy, setBusy] = useState(false)
  const [selection, setSelection] = useState<{ files: File[]; mode: GoChatUploadMode; conversationId: string; draftToClear?: string; initialCaption?: string } | null>(null)
  const pendingFileNavigation = useRef<{ id: string | null } | null>(null)
  const [fileEntries, setFileEntries] = useState<FileEntry[]>([])
  const [online, setOnline] = useState(true)
  const [, setFileRevision] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!error) return
    const message = /failed to fetch|typeerror|networkerror|fetch failed|network request failed|load failed/i.test(error)
      ? "Couldn't connect to GoChat. Check your connection and try again."
      : /permission denied|not authorized|row.level security/i.test(error)
        ? "You don't have permission to do that in GoChat."
      : /PGRST[0-9]+|SQLSTATE|stack trace|could not find the function|relation .* does not exist/i.test(error)
          ? "GoChat couldn't complete that action. Please try again."
          : error
    showErrorToast(message)
    setError('')
  }, [error])
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [addingMember, setAddingMember] = useState(false)
  const [manageMembers, setManageMembers] = useState<'members' | 'changes' | null>(null)
  const [clearChatId, setClearChatId] = useState<string | null>(null)
  const [deleteChat, setDeleteChat] = useState<{ id: string; title: string } | null>(null)
  const [deleteNotice, setDeleteNotice] = useState<number | null>(null)
  useEffect(() => {
    if (deleteNotice === null) return
    const timer = window.setTimeout(() => setDeleteNotice(null), 3500)
    return () => window.clearTimeout(timer)
  }, [deleteNotice])
  const [manageContact, setManageContact] = useState<GoChatManagedMember | null>(null)
  const [groupNameEditor, setGroupNameEditor] = useState<{ id: string; name: string } | null>(null)
  const [attachOpen, setAttachOpen] = useState(false)
  const attachmentMenuRef = useRef<HTMLDivElement>(null)
  const attachmentButtonRef = useRef<HTMLButtonElement>(null)
  const documentInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!attachOpen) return
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !attachmentMenuRef.current?.contains(event.target)) {
        setAttachOpen(false)
      }
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAttachOpen(false)
        attachmentButtonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside, true)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside, true)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [attachOpen])
  const [messageMenu, setMessageMenu] = useState<string | null>(null)
  const [hiddenDeleted, setHiddenDeleted] = useState<string[]>([])
  const hiddenDeletedKey = `gochat-hidden-deleted:${me.id}`
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(hiddenDeletedKey) || '[]')
      setHiddenDeleted(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [])
    } catch { setHiddenDeleted([]) }
  }, [hiddenDeletedKey])

  function hideDeletedMessage(id: string) {
    setHiddenDeleted(current => {
      const next = [...new Set([...current, id])]
      try { localStorage.setItem(hiddenDeletedKey, JSON.stringify(next)) } catch { /* Storage may be unavailable. */ }
      return next
    })
  }
  const [pollOpen, setPollOpen] = useState(false)
  const [pollQuestion, setPollQuestion] = useState('')
  const [pollOptions, setPollOptions] = useState(['', ''])
  const [forwardId, setForwardId] = useState<string | null>(null)
  const [forwardSelection, setForwardSelection] = useState<string[] | null>(null)
  const [forwardBatch, setForwardBatch] = useState<string[]>([])
  const sharedForward = useRef(false)
  useEffect(() => { if (!forwardId) sharedForward.current = false }, [forwardId])
  function forwardShared(ids: string[]) {
    if (!ids.length) return
    sharedForward.current = true
    setForwardBatch(ids); setForwardId(ids[0]); setFileForwardError(null)
  }
  const [forwardBusy, setForwardBusy] = useState(false)
  const [fileForwardError, setFileForwardError] = useState<string | null>(null)
  const forwardedText = useRef(new Map<string, { captionId: string; captionSent: boolean }>())
  useEffect(() => { forwardedText.current.clear() }, [forwardId])
  const [editId, setEditId] = useState<string | null>(null)
  const [signedUrls, setSignedUrls] = useState<Record<string,string>>({})
  const [mention, setMention] = useState<{ start: number; end: number; query: string } | null>(null)
  const [draftMentions, setDraftMentions] = useState<GoChatMention[]>([])
  const [mentionIndex, setMentionIndex] = useState(0)
  const setMentionOpen = (open: boolean) => { if (!open) setMention(null) }
  const [typingActors, setTypingActors] = useState<Record<string, { name: string; conversationId: string; until: number }>>({})
  const typingNames = Object.values(typingActors).filter(actor => actor.conversationId === selected).map(actor => actor.name)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const cameraVideo = useRef<HTMLVideoElement>(null)
  const cameraStream = useRef<MediaStream | null>(null)
  const active = chats.find(chat => chat.id === selected)
  const activeContactId = active?.kind === 'direct' ? active.members.find(member => member.id !== me.id)?.id : undefined
  const [contactPhone, setContactPhone] = useState<{ id: string; value: string | null } | null>(null)
  const activeContactPhone = contactPhone?.id === activeContactId ? contactPhone?.value : null
  useEffect(() => {
    if (!info || !activeContactId) return
    let live = true
    void supabase.from('profiles').select('phone').eq('id', activeContactId).maybeSingle().then(({ data }) => {
      if (live) setContactPhone({ id: activeContactId, value: data?.phone ?? null })
    })
    return () => { live = false }
  }, [info, activeContactId, supabase])
  const [pendingMemberHistory, setPendingMemberHistory] = useState<Record<string, number>>({})
  const [historyNotice, setHistoryNotice] = useState<string | null>(null)
  const memberNoticeKey = messages.filter(message => message.kind === 'system' && message.body.startsWith('added '))
    .map(message => message.id).join(',')
  useEffect(() => {
    let cancelled = false
    setPendingMemberHistory({})
    setHistoryNotice(null)
    if (selected && active?.kind === 'group' && memberNoticeKey) {
      void supabase.rpc('chat_pending_member_history', { p_conversation_id: selected }).then(({ data, error }) => {
        if (cancelled || error) return
        setPendingMemberHistory(Object.fromEntries(((data ?? []) as { notice_id: string; available_count: number }[])
          .map(row => [row.notice_id, Number(row.available_count)])))
      })
    }
    return () => { cancelled = true }
  }, [supabase, selected, active?.kind, memberNoticeKey])
  function updateMention(value: string, range: readonly [number, number]) {
    const match = range[0] === range[1] && active?.kind === 'group'
      ? /(?:^|\s)@([^\s@]*)$/.exec(value.slice(0, range[0])) : null
    const next = match ? { start: range[0] - match[1].length - 1, end: range[0], query: match[1] } : null
    setMention(previous => {
      if (previous?.start === next?.start && previous?.query === next?.query && previous?.end === next?.end) return previous
      return next
    })
    setMentionIndex(0)
  }
  const mentionMembers = mention && active?.kind === 'group'
    ? active.members.filter(person => person.id !== me.id && person.name.toLocaleLowerCase().includes(mention.query.toLocaleLowerCase())) : []
  const showMentionAll = !!mention && 'all'.includes(mention.query.toLocaleLowerCase())
  const mentionCount = mentionMembers.length + Number(showMentionAll)
  function changeDraft(value: string) {
    if (dismissedPreview && firstGoChatLink(value) !== dismissedPreview) setDismissedPreview(null)
    setDraftMentions(current => updateMentionOffsets(draft, value, current))
    setDraft(value)
  }
  function selectMention(name: string, id: string | null) {
    if (!mention || !composerInput.current) return
    const next = insertComposerText(composerInput.current, '@' + name + ' ', [mention.start, mention.end])
    const start = mentionOffset(next, mention.start)
    setDraftMentions(current => [...updateMentionOffsets(draft, next, current),
      { id, label: name, start, end: start + Array.from('@' + name).length }].sort((a, b) => a.start - b.start))
    setDraft(next)
    composerRange.current = [mention.start + name.length + 2, mention.start + name.length + 2]
    setMention(null)
  }
  const replyRole = reply?.senderId === me.id ? me.role
    : active?.members.find(member => member.id === reply?.senderId)?.role
      ?? reply?.senderRole
      ?? directory.find(person => person.id === reply?.senderId)?.role
  const replyNameColor = replyRole ? ROLE_STYLES[replyRole as AppRole]?.avatar.split(' ').find(value => value.startsWith('text-')) : undefined
  const canCreateStaffGroup = ['super_admin', 'manager', 'team_lead'].includes(me.role) || me.role === 'employee' && ['hr', 'human resources'].includes((me.jobTitle ?? '').toLowerCase())
  const canCreateClientGroup = creatableClients.length > 0
  const canCreateGroup = canCreateStaffGroup || canCreateClientGroup
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const pinRequest = useRef(0)
  const refreshPins = useCallback(async (id: string) => {
    const request = ++pinRequest.current
    const { data, error } = await supabase.rpc('chat_pinned_messages', { p_conversation_id: id })
    if (!error && selectedRef.current === id && request === pinRequest.current) setPins((data ?? []) as MessagePin[])
  }, [supabase])

  useEffect(() => {
    setPins([])
    setPinDialog(null)
    setJumpTarget(null)
    setHighlighted(null)
    if (selected) void refreshPins(selected)
  }, [selected, refreshPins])

  useEffect(() => {
    const expiries = pins.flatMap(pin => pin.expiresAt ? [Date.parse(pin.expiresAt)] : []).filter(time => time > Date.now())
    if (!selected || !expiries.length) return
    // Clamp long delays to the browser timer limit.
    const delay = Math.min(2_147_483_647, Math.max(0, Math.min(...expiries) - Date.now() + 100))
    const timer = window.setTimeout(() => void refreshPins(selected), delay)
    return () => window.clearTimeout(timer)
  }, [pins, selected, refreshPins])
  const signedUntil = useRef<Record<string, number>>({})
  const drafts = useRef<Record<string, ChatDraft>>({})
  const draftSortTimes = useRef<Record<string, number>>({})
  const draftStorageReady = useRef(false)
  const [, refreshDraftList] = useState(0)
  const draftStorageKey = `gochat:drafts:v1:${me.id}`
  const saveDraft = useCallback((id: string, value: Omit<ChatDraft, 'updatedAt'> | null) => {
    const previous = drafts.current[id]
    const hasDraft = !!value && !!(value.text.trim() || value.reply || value.editId)
    if (!hasDraft && !previous) return
    if (hasDraft && previous && previous.text === value!.text && previous.editId === value!.editId
      && previous.reply?.id === value!.reply?.id && previous.dismissedPreview === value!.dismissedPreview
      && JSON.stringify(previous.mentions) === JSON.stringify(value!.mentions)) return
    if (hasDraft && value) drafts.current[id] = { ...value, updatedAt: Date.now() }
    else delete drafts.current[id]
    if (draftStorageReady.current) {
      try { localStorage.setItem(draftStorageKey, JSON.stringify(drafts.current)) } catch { /* Keep drafts in memory if storage is unavailable. */ }
    }
    refreshDraftList(version => version + 1)
  }, [draftStorageKey])
  useEffect(() => {
    drafts.current = {}
    draftSortTimes.current = {}
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(draftStorageKey) ?? '{}')
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [id, entry] of Object.entries(saved)) {
          if (!/^[0-9a-f-]{36}$/i.test(id) || !entry || typeof entry.text !== 'string' || !Array.isArray(entry.mentions)) continue
          drafts.current[id] = { ...entry, updatedAt: Number(entry.updatedAt) || 0 }
          if (!entry.editId && entry.text.trim()) draftSortTimes.current[id] = drafts.current[id].updatedAt
        }
      }
    } catch { /* Storage may be disabled or contain an invalid value. */ }
    draftStorageReady.current = true
    refreshDraftList(version => version + 1)
    return () => { draftStorageReady.current = false }
  }, [draftStorageKey])
  useEffect(() => {
    if (selected && draftStorageReady.current) {
      saveDraft(selected, { text: draft, mentions: draftMentions, dismissedPreview, reply, editId })
    }
  }, [selected, draft, draftMentions, dismissedPreview, reply, editId, saveDraft])
  const pendingMessages = useRef<Record<string, Message[]>>({})
  const sendingIds = useRef(new Set<string>())
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({})
  const [messageDetails, setMessageDetails] = useState<Record<string, { rows?: Recipient[]; error: boolean }>>({})
  const detailConversations = useRef(new Map<string, string>())
  const detailRequests = useRef(new Map<string, number>())
  const detailRequestSequence = useRef(0)
  const loadMessageDetails = useCallback((messageId: string, conversationId: string, refresh = false) => {
    if (!refresh && detailRequests.current.has(messageId)) return
    detailConversations.current.set(messageId, conversationId)
    const request = ++detailRequestSequence.current
    detailRequests.current.set(messageId, request)
    async function fetchDetails(): Promise<{ recipients: Recipient[] }> {
      const result = await supabase.rpc('chat_message_info', { p_message_id: messageId })
      if (!result.error) return { recipients: (result.data ?? []) as Recipient[] }
      if (result.error.code !== 'PGRST202' && result.error.code !== '42883') throw result.error
      const response = await fetch(`/api/gochat/messages/${messageId}/info`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Message info unavailable')
      return await response.json() as { recipients: Recipient[] }
    }
    void fetchDetails().then(data => {
        if (detailRequests.current.get(messageId) !== request) return
        setMessageDetails(current => ({ ...current, [messageId]: { rows: data.recipients, error: false } }))
      }, () => {
        if (detailRequests.current.get(messageId) !== request) return
        detailRequests.current.delete(messageId)
        setMessageDetails(current => ({ ...current, [messageId]: { ...current[messageId], error: !current[messageId]?.rows } }))
      })
  }, [supabase])
  const refreshMessageDetails = useCallback((conversationId: string) => {
    for (const [messageId, id] of detailConversations.current) {
      if (id === conversationId) loadMessageDetails(messageId, id, true)
    }
  }, [loadMessageDetails])
  const readThrough = useRef<Record<string, string>>({})
  const pendingReads = useRef<Record<string, string>>({})
  const chatsRef = useRef(chats)
  chatsRef.current = chats
  const [previewDetails, setPreviewDetails] = useState<Record<string, { createdAt: string; messageId: string; receipt?: Receipt; attachmentName?: string }>>({})
  const [receiptVersion, setReceiptVersion] = useState(0)
  const previewRequests = JSON.stringify(chats.flatMap(chat => {
    const last = chat.lastMessage
    if (!last || last.kind === 'system') return []
    const outgoing = last.senderId === me.id
    const filePreview = last.kind === 'document' || last.kind === 'image' || last.kind === 'video'
    return outgoing || filePreview ? [{ chatId: chat.id, createdAt: last.createdAt, senderId: last.senderId, outgoing }] : []
  }))

  useEffect(() => {
    const previews = JSON.parse(previewRequests) as { chatId: string; createdAt: string; senderId?: string | null; outgoing: boolean }[]
    if (!previews.length) return
    let live = true
    async function refreshPreviews() {
      const next: Record<string, { createdAt: string; messageId: string; receipt?: Receipt; attachmentName?: string }> = {}
      // Resolve the inbox's latest messages without loading entire conversations.
      for (let offset = 0; offset < previews.length; offset += 50) {
        const batch = previews.slice(offset, offset + 50)
        const result = await supabase.from('chat_messages').select('id, conversation_id, created_at, sender_id, attachment_name, deleted_at')
          .in('conversation_id', batch.map(item => item.chatId))
          .in('created_at', batch.map(item => item.createdAt))
          .order('created_at', { ascending: false }).order('id', { ascending: false })
        if (!live || result.error) return
        const rows = (result.data ?? []) as { id: string; conversation_id: string; created_at: string; sender_id: string | null; attachment_name: string | null; deleted_at: string | null }[]
        await Promise.all(batch.map(async item => {
          const row = rows.find(message => message.conversation_id === item.chatId
            && message.sender_id === item.senderId && Date.parse(message.created_at) === Date.parse(item.createdAt))
          if (!row) return
          const detail: { createdAt: string; messageId: string; receipt?: Receipt; attachmentName?: string } = { createdAt: item.createdAt, messageId: row.id }
          if (!row.deleted_at && row.attachment_name) detail.attachmentName = row.attachment_name
          next[item.chatId] = detail
          if (!item.outgoing) return
          const summary = await supabase.rpc('chat_receipt_summary', {
            p_conversation_id: item.chatId, p_message_ids: [row.id],
          })
          const receipt = (summary.data as Receipt[] | null)?.[0]
          if (!summary.error && receipt) detail.receipt = receipt
        }))
      }
      if (live) setPreviewDetails(current => Object.fromEntries(Object.entries(next).map(([id, detail]) => {
        const previous = current[id]
        return [id, previous?.messageId === detail.messageId && previous.receipt && detail.receipt &&
          previous.receipt.read_count >= detail.receipt.read_count && previous.receipt.delivered >= detail.receipt.delivered
          ? { ...detail, receipt: previous.receipt } : detail]
      })))
    }
    void refreshPreviews().catch(() => {})
    return () => { live = false }
  }, [previewRequests, receiptVersion, supabase])
  const hasOlder = useRef(true)
  const detailVersions = useRef<Record<string, number>>({})
  const detailSequence = useRef(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderAvailable, setOlderAvailable] = useState(false)
  const messageScroll = useRef<HTMLDivElement>(null)
  const scrollAnchor = useRef<{ height: number; top: number } | null>(null)
  const nearBottom = useRef(true)
  const [mentionCounts, setMentionCounts] = useState<Record<string, number>>({})
  const [mentionTargets, setMentionTargets] = useState<MentionTarget[]>([])
  const mentionOpening = useRef<Promise<void> | null>(null)
  const mentionOpenVersion = useRef(0)
  const mentionRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mentionRefreshVersion = useRef(0)
  const unreadBelow = useRef(new Set<string>())
  const [scrollControls, setScrollControls] = useState({ far: false, count: 0 })
  const updateScrollControls = useCallback(() => {
    const el = messageScroll.current
    if (!el) return
    const bottom = el.getBoundingClientRect().bottom
    let count = 0
    for (const id of unreadBelow.current) {
      const node = el.querySelector<HTMLElement>(`[data-gochat-message-id="${CSS.escape(id)}"]`)
      if (!node) continue
      if (node.getBoundingClientRect().top >= bottom) count++
      else unreadBelow.current.delete(id)
    }
    const far = el.scrollHeight - el.scrollTop - el.clientHeight > 150
    setScrollControls(previous => previous.far === far && previous.count === count ? previous : { far, count })
  }, [])
  const refreshMentionCounts = useCallback(() => {
    const version = ++mentionRefreshVersion.current
    if (mentionRefreshTimer.current) clearTimeout(mentionRefreshTimer.current)
    mentionRefreshTimer.current = setTimeout(() => {
      void supabase.rpc('chat_unread_mention_counts').then(({ data, error }) => {
        if (error || version !== mentionRefreshVersion.current) return
        const rows = (data ?? []) as { conversation_id: string; count: number }[]
        setMentionCounts(Object.fromEntries(rows.map(row => [row.conversation_id, Number(row.count)])))
      }, () => {})
    }, 100)
  }, [supabase])
  useEffect(() => () => {
    if (mentionRefreshTimer.current) clearTimeout(mentionRefreshTimer.current)
    mentionRefreshVersion.current++
  }, [])
  useLayoutEffect(() => { updateScrollControls() }, [messages, selected, updateScrollControls])
  const [unreadDivider, setUnreadDivider] = useState<{ id: string; count: number } | null>(null)
  const unreadOpening = useRef<string | null>(null)
  const unreadScrollTarget = useRef<string | null>(null)
  const [memberCandidates, setMemberCandidates] = useState<Person[]>([])
  const [memberCandidatesLoading, setMemberCandidatesLoading] = useState(false)
  const [memberCandidatesError, setMemberCandidatesError] = useState<string | null>(null)

  useEffect(() => {
    if (selected && !chats.some(chat => chat.id === selected)) {
      selectedRef.current = null
      setSelected(null)
      setMessages([])
      setDraft('')
      setReply(null)
      setEditId(null)
      setInfo(false)
    }
  }, [selected, chats])

  useEffect(() => {
    if (!addingMember || !selected) { setMemberCandidates([]); setMemberCandidatesError(null); setMemberCandidatesLoading(false); return }
    let live = true
    setMemberCandidatesLoading(true)
    setMemberCandidatesError(null)
    void supabase.rpc('chat_member_candidates', { p_conversation_id: selected }).then(result => {
      if (!live) return
      if (result.error) setMemberCandidatesError(result.error.message)
      else setMemberCandidates((result.data ?? []) as Person[])
      setMemberCandidatesLoading(false)
    }, () => {
      if (live) { setMemberCandidatesError('Unable to load members. Close and try again.'); setMemberCandidatesLoading(false) }
    })
    return () => { live = false }
  }, [addingMember, selected, supabase])

  useLayoutEffect(() => {
    composerRange.current = null
    if (active?.id && !newPanel) composerInput.current?.focus({ preventScroll: true })
  }, [active?.id, newPanel])

  useLayoutEffect(() => {
    const element = messageScroll.current
    if (!element) return
    const updateScrollbarWidth = () => {
      element.style.setProperty('--gochat-scrollbar-width', `${element.offsetWidth - element.clientWidth}px`)
    }
    updateScrollbarWidth()
    const observer = new ResizeObserver(updateScrollbarWidth)
    observer.observe(element)
    return () => observer.disconnect()
  }, [selected])

  useLayoutEffect(() => {
    const element = messageScroll.current
    if (!element) return
    if (unreadScrollTarget.current) {
      const target = element.querySelector<HTMLElement>(`[data-gochat-unread-divider]`)
      if (target) {
        element.scrollTop += target.getBoundingClientRect().top - element.getBoundingClientRect().top - 12
        unreadScrollTarget.current = null
        nearBottom.current = false
      }
    } else if (scrollAnchor.current) {
      const { height, top } = scrollAnchor.current
      element.scrollTop = top + element.scrollHeight - height
      scrollAnchor.current = null
    } else if (nearBottom.current) element.scrollTop = element.scrollHeight
    const keepLatestMessageInView = () => {
      if (nearBottom.current && !scrollAnchor.current) element.scrollTop = element.scrollHeight
    }
    const observer = new ResizeObserver(keepLatestMessageInView)
    observer.observe(element)
    const list = element.querySelector('.gochat-message-list')
    if (list) observer.observe(list)
    return () => observer.disconnect()
  }, [messages, selected])

  useEffect(() => {
    if (!unreadDivider) return
    const timer = window.setTimeout(() => setUnreadDivider(null), 30000)
    return () => window.clearTimeout(timer)
  }, [unreadDivider])

  const signFiles = useCallback(async (paths: string[]) => {
    const needed = [...new Set(paths)].filter(path => (signedUntil.current[path] ?? 0) < Date.now())
    if (!needed.length) return
    const result = await supabase.storage.from('chat-files').createSignedUrls(needed, 3600)
    if (result.error) { setError(result.error.message); return }
    const urls: Record<string, string> = {}
    for (const file of result.data ?? []) {
      if (file.signedUrl && file.path) {
        urls[file.path] = file.signedUrl
        signedUntil.current[file.path] = Date.now() + 50 * 60 * 1000
      }
    }
    setSignedUrls(current => ({ ...current, ...urls }))
  }, [supabase])

  useEffect(() => {
    if (!selected) return
    const ids = JSON.parse(missingReplySources) as string[]
    if (!ids.length) return
    let live = true
    async function loadReplySources() {
      const sources: Message[] = []
      for (let offset = 0; offset < ids.length; offset += 20) {
        const results = await Promise.all(ids.slice(offset, offset + 20).map(id =>
          supabase.rpc('chat_message_detail', { p_conversation_id: selected, p_message_id: id })))
        if (!live) return
        for (const result of results) if (!result.error && result.data) sources.push(result.data as Message)
      }
      if (!live || !sources.length) return
      setReplySources(current => ({ ...current, ...Object.fromEntries(sources.map(source => [source.id, source])) }))
      void signFiles(sources.flatMap(source => source.kind === 'image' && source.attachmentPath ? [source.attachmentPath] : []))
    }
    void loadReplySources().catch(() => {})
    return () => { live = false }
  }, [selected, missingReplySources, supabase, signFiles])

  const visiblePreviewCache = useRef(new Map<string, { stamp: string; message: Chat['lastMessage'] }>())
  const resolveVisiblePreview = useCallback(async (chat: Chat): Promise<Chat> => {
    const last = chat.lastMessage
    if (!last || last.kind !== 'system' || last.body !== 'unpinned a message') return chat
    const cached = visiblePreviewCache.current.get(chat.id)
    if (cached?.stamp === last.createdAt) return { ...chat, lastMessage: cached.message }

    try {
    let page = await supabase.rpc('chat_messages_page', { p_conversation_id: chat.id })
    while (!page.error) {
      const messages = (page.data ?? []) as Message[]
      const visible = [...messages].reverse().find(message =>
        !(message.kind === 'system' && message.body === 'unpinned a message'))
      if (visible) {
        const preview = {
          body: visible.body, kind: visible.kind, senderId: visible.senderId,
          senderName: visible.senderName, createdAt: visible.createdAt, deletedAt: visible.deletedAt,
        }
        visiblePreviewCache.current.set(chat.id, { stamp: last.createdAt, message: preview })
        return { ...chat, lastMessage: preview }
      }
      const first = messages[0]
      if (!first || messages.length < 100) {
        visiblePreviewCache.current.set(chat.id, { stamp: last.createdAt, message: null })
        return { ...chat, lastMessage: null }
      }
      page = await supabase.rpc('chat_messages_before', {
        p_conversation_id: chat.id, p_before_at: first.createdAt, p_before_id: first.id, p_limit: 100,
      })
    }
    } catch {
      // Keep the rest of the inbox usable if this preview cannot be loaded.
    }
    return chat
  }, [supabase])

  const loadInbox = useCallback(async (id?: string) => {
    refreshMentionCounts()
    if (id) {
      const result = await supabase.rpc('chat_inbox_item', { p_conversation_id: id })
      if (result.error) { setError(result.error.message); return }
      const rawItem = result.data as Chat | null
      const item = rawItem ? reconcileReadChat(await resolveVisiblePreview(rawItem), readThrough.current[id]) : null
      setChats(current => {
        const next = current.filter(chat => chat.id !== id)
        if (item) next.push(item)
        return next.sort((a, b) => (b.pinnedAt ?? '').localeCompare(a.pinnedAt ?? '') || b.updatedAt.localeCompare(a.updatedAt))
      })
      if (item?.imagePath) void signFiles([item.imagePath])
      return
    }
    try {
      const result = await supabase.rpc('chat_inbox')
      if (result.error) { setError(result.error.message); return }
      const items = await Promise.all(((result.data ?? []) as Chat[]).map(async chat =>
        reconcileReadChat(await resolveVisiblePreview(chat), readThrough.current[chat.id])))
      setChats(items)
      void signFiles(items.flatMap(chat => chat.imagePath ? [chat.imagePath] : []))
    } catch {
      setError('Unable to load conversations. Please refresh to try again.')
    } finally {
      setInboxLoading(false)
    }
  }, [supabase, signFiles, refreshMentionCounts, resolveVisiblePreview])

  useEffect(() => {
    setPinPermissionsOpen(false)
    setAddingMember(false)
    setManageMembers(null)
    setManageContact(null)
    setGroupSettingsAllowed(null)
    setPostingAllowed(null)
    setGroupSettingsError(null)
    if (!selected || active?.kind !== 'group') return
    let cancelled = false
    void supabase.rpc('chat_group_posting_permission', { p_conversation_id: selected }).then(result => {
      if (!cancelled && !result.error && typeof result.data === 'boolean') setPostingAllowed(result.data)
    })
    void supabase.rpc('chat_group_settings_permission', { p_conversation_id: selected }).then(result => {
      if (cancelled) return
      if (!result.error && typeof result.data === 'boolean') setGroupSettingsAllowed(result.data)
      else setGroupSettingsError('Unable to load group permissions. Please try again.')
    })
    return () => { cancelled = true }
  }, [selected, active?.kind, supabase])

  useEffect(() => {
    void signFiles(pins.flatMap(pin => pin.message.kind === 'image' && pin.message.attachmentPath ? [pin.message.attachmentPath] : []))
  }, [pins, signFiles])

  const applyReadLocally = useCallback((id: string, at: string) => {
    if (document.visibilityState !== 'visible') return
    const previous = readThrough.current[id]
    if (!previous || Date.parse(at) > Date.parse(previous)) readThrough.current[id] = at
    const chat = chatsRef.current.find(item => item.id === id)
    if (chat?.unread && (!chat.lastMessage || Date.parse(chat.lastMessage.createdAt) <= Date.parse(at))) {
      if (!pendingReads.current[id]) notifyGoChatReadState({ conversationId: id, phase: 'pending' })
      pendingReads.current[id] = at
    } else if (pendingReads.current[id] && Date.parse(at) > Date.parse(pendingReads.current[id])) {
      pendingReads.current[id] = at
    }
    setChats(current => current.map(chat => chat.id === id ? reconcileReadChat(chat, readThrough.current[id]) : chat))
  }, [])

  const finishRead = useCallback((id: string, at: string, failed: boolean) => {
    if (failed && readThrough.current[id] && Date.parse(readThrough.current[id]) <= Date.parse(at)) delete readThrough.current[id]
    if (!pendingReads.current[id] || Date.parse(pendingReads.current[id]) > Date.parse(at)) return
    delete pendingReads.current[id]
    notifyGoChatReadState({ conversationId: id, phase: 'settled' })
  }, [])

  const markReadThrough = useCallback(async (id: string, message: Message) => {
    if (document.visibilityState !== 'visible') return
    applyReadLocally(id, message.createdAt)
    try {
      const result = await supabase.rpc('chat_mark_read_through', { p_conversation_id: id, p_message_id: message.id })
      finishRead(id, message.createdAt, !!result.error)
    } catch {
      finishRead(id, message.createdAt, true)
    }
    void loadInbox(id)
  }, [supabase, loadInbox, applyReadLocally, finishRead])

  const load = useCallback(async () => {
    const [, people, clients] = await Promise.all([loadInbox(), supabase.rpc('chat_directory'), supabase.rpc('chat_creatable_clients')])
    if (people.error) setError(people.error.message)
    else setDirectory((people.data ?? []) as Person[])
    if (clients.error) setError(clients.error.message)
    else setCreatableClients((clients.data ?? []) as CreatableClient[])
    const clientIds = [...new Set(((people.data ?? []) as Person[]).flatMap(person =>
      person.role === 'client' && person.clientId ? [person.clientId] : []))]
    if (clientIds.length) {
      const result = await supabase.from('clients').select('id,company_name').in('id', clientIds)
      if (!result.error) setDirectoryCompanies(Object.fromEntries((result.data ?? []).map(client => [client.id, client.company_name])))
    }
  }, [supabase, loadInbox])

  useEffect(() => { void load().catch(() => setError("Couldn't connect to GoChat. Check your connection and try again.")) }, [load])
  useEffect(() => {
    if (!groupClient || groupAudience !== 'client') { setClientGroupCandidates([]); return }
    let live = true
    void supabase.rpc('chat_group_directory', { p_client_id: groupClient }).then(result => {
      if (!live) return
      if (result.error) setError(result.error.message)
      else setClientGroupCandidates((result.data ?? []) as Person[])
    })
    return () => { live = false }
  }, [groupClient, groupAudience, supabase])
  useEffect(() => () => cameraStream.current?.getTracks().forEach(track => track.stop()), [])
  useEffect(() => {
    if (!cameraOpen) return
    const video = cameraVideo.current
    const stream = cameraStream.current
    if (!video || !stream) return
    video.srcObject = stream
    let active = true
    const ended = () => {
      if (active) { setCameraReady(false); setCameraError('The camera disconnected. Close and reopen it to try again.') }
    }
    stream.getVideoTracks().forEach(track => track.addEventListener('ended', ended))
    void video.play().catch(() => {
      if (active) setCameraError('The camera preview could not start. Close and reopen it to try again.')
    })
    return () => {
      active = false
      stream.getVideoTracks().forEach(track => track.removeEventListener('ended', ended))
      video.srcObject = null
    }
  }, [cameraOpen])

  const syncReceipts = useCallback(async (id: string, items: Message[]) => {
    const incoming = items.filter(m => m.senderId && m.senderId !== me.id && m.kind !== 'system').map(m => m.id)
    const outgoing = items.filter(m => m.senderId === me.id && m.kind !== 'system').map(m => m.id)
    if (incoming.length) {
      void supabase.rpc('chat_ack_messages', {
        p_conversation_id: id, p_message_ids: incoming, p_read: document.visibilityState === 'visible',
      }).then(({ error }) => {
        if (error && selectedRef.current === id && document.visibilityState === 'visible') {
          setError("Couldn't update message read status. Please try again.")
        }
      }, () => {
        if (selectedRef.current === id && document.visibilityState === 'visible') {
          setError("Couldn't update message read status. Please try again.")
        }
      })
    }
    if (outgoing.length) {
      const result = await supabase.rpc('chat_receipt_summary', { p_conversation_id: id, p_message_ids: outgoing })
      if (selectedRef.current !== id || result.error) return
      const rows = (result.data ?? []) as { message_id: string; recipients: number; delivered: number; read_count: number }[]
      setReceipts(current => mergeChatReceipts(current, rows))
    }
  }, [me.id, supabase])

  const fetchLatest = useCallback(async (id: string) => {
    const result = await supabase.rpc('chat_messages_page', { p_conversation_id: id })
    const pendingAt = pendingReads.current[id]
    if (pendingAt) {
      const fetched = (result.data ?? []) as Message[]
      const readMessage = selectedRef.current === id ? fetched.at(-1)
        : fetched.filter(message => Date.parse(message.createdAt) <= Date.parse(pendingAt)).at(-1)
      if (result.error || !readMessage || document.visibilityState !== 'visible') {
        finishRead(id, pendingAt, true)
        void loadInbox(id)
      } else {
        void markReadThrough(id, readMessage)
      }
    }
    if (selectedRef.current !== id) return
    if (result.error) { setError(result.error.message); return }
    setLoadedConversation(id)
    const items = (result.data ?? []) as Message[]
    void syncReceipts(id, items)
    setMessages(current => {
      // Retain previously loaded history while replacing the latest page.
      const latestIds = new Set(items.map(message => message.id))
      const first = items[0]
      const overlap = current.some(message => latestIds.has(message.id))
      const history = current.filter(message => overlap && !latestIds.has(message.id) && !message.delivery && first &&
        (message.createdAt < first.createdAt || message.createdAt === first.createdAt && message.id < first.id))
      const last = items[items.length - 1]
      const newer = current.filter(message => !latestIds.has(message.id) && !message.delivery && last &&
        (message.createdAt > last.createdAt || message.createdAt === last.createdAt && message.id > last.id))
      const pending = current.filter(message => message.delivery && !latestIds.has(message.id))
      return [...history, ...items, ...newer, ...pending]
    })
    if (!hasOlder.current || items.length < 100) setOlderAvailable(false)
    else setOlderAvailable(true)
    void signFiles(items.flatMap(message => message.kind === 'image' && message.attachmentPath ? [message.attachmentPath] : []))
    if (!pendingAt && document.visibilityState === 'visible' && items.length) {
      void markReadThrough(id, items[items.length - 1])
    }
  }, [supabase, signFiles, syncReceipts, markReadThrough, finishRead, loadInbox])

  const fetchOne = useCallback(async (conversationId: string, messageId: string) => {
    const version = ++detailSequence.current
    detailVersions.current[messageId] = version
    const result = await supabase.rpc('chat_message_detail', {
      p_conversation_id: conversationId, p_message_id: messageId,
    })
    if (selectedRef.current !== conversationId || detailVersions.current[messageId] !== version) return
    delete detailVersions.current[messageId]
    if (result.error) { setError(result.error.message); return }
    const message = result.data as Message | null
    const lastKnown = messagesRef.current.at(-1)
    if (message && message.senderId !== me.id && message.kind !== 'system' && !message.deletedAt &&
      !nearBottom.current && (!lastKnown || message.createdAt > lastKnown.createdAt)) {
      unreadBelow.current.add(message.id)
      if (message.mentions?.some(mention => mention.id === me.id || mention.id === null && mention.label === 'all') ||
        message.replyTo && messagesRef.current.some(parent => parent.id === message.replyTo && parent.senderId === me.id)) {
        setMentionTargets(current => current.some(target => target.message_id === message.id) ? current :
          [...current, { message_id: message.id, created_at: message.createdAt }])
      }
    }
    setMessages(current => {
      const rest = current.filter(item => item.id !== messageId)
      if (!message) return rest
      return [...rest, message].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    })
    if (!message) return
    void syncReceipts(conversationId, [message])
    if (message.kind === 'image' && message.attachmentPath) void signFiles([message.attachmentPath])
    if (document.visibilityState === 'visible') {
      void markReadThrough(conversationId, message)
    }
  }, [supabase, syncReceipts, signFiles, markReadThrough, me.id])

  function openConversation(id: string | null, selectionDiscarded = false) {
    setGoChatView('chats')
    setSelectedCallHistory(null)
    if (id === selectedRef.current) return
    if (selection && !selectionDiscarded) {
      pendingFileNavigation.current = { id }
      window.dispatchEvent(new Event('gochat-discard-selection'))
      return
    }
    if (selectedRef.current) {
      const previousId = selectedRef.current
      saveDraft(previousId, { text: draft, mentions: draftMentions, dismissedPreview, reply, editId })
      const savedDraft = drafts.current[previousId]
      if (savedDraft?.text.trim() && !savedDraft.editId) draftSortTimes.current[previousId] = savedDraft.updatedAt
      else delete draftSortTimes.current[previousId]
      refreshDraftList(version => version + 1)
    }
    const saved = id ? drafts.current[id] : undefined
    selectedRef.current = id
    setDeleteSelection(null)
    setForwardSelection(null)
    setForwardBatch([])
    setForwardId(null)
    setMenuDialog(null)
    setMenu(false)
    setDeleteConfirm(false)
    const chat = id ? chatsRef.current.find(item => item.id === id) : undefined
    const mentionVersion = ++mentionOpenVersion.current
    setMentionTargets([])
    unreadBelow.current.clear()
    setScrollControls({ far: false, count: 0 })
    mentionOpening.current = id && chat?.kind === 'group' ? (async () => {
      const result = await supabase.rpc('chat_unread_mention_rows', { p_conversation_id: id })
      if (selectedRef.current === id && mentionOpenVersion.current === mentionVersion && !result.error) {
        setMentionTargets((result.data ?? []) as MentionTarget[])
      }
    })().catch(() => {}) : null
    setUnreadDivider(null)
    unreadScrollTarget.current = null
    unreadOpening.current = id && chat?.unread ? id : null
    if (id && chat?.unread && chat.lastMessage) applyReadLocally(id, chat.lastMessage.createdAt)
    setDismissedPreview(saved?.dismissedPreview ?? null)
    setDraft(saved?.text ?? '')
    setDraftMentions(saved?.mentions ?? [])
    setMention(null)
    setReply(saved?.reply ?? null)
    setEditId(saved?.editId ?? null)
    setMessages(id ? pendingMessages.current[id] ?? [] : [])
    setLoadedConversation(null)
    setOlderAvailable(false)
    hasOlder.current = true
    nearBottom.current = true
    scrollAnchor.current = null
    setAddingMember(false)
    setSelected(id)
    setInfo(false)
    setMessageInfoId(null)
  }

  const openCallConversation = useRef(openConversation)
  openCallConversation.current = openConversation
  useEffect(() => {
    const onOpenCallChat = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      if (typeof id === 'string') openCallConversation.current(id)
    }
    window.addEventListener('gochat-open-call-chat', onOpenCallChat)
    return () => window.removeEventListener('gochat-open-call-chat', onOpenCallChat)
  }, [])
  useEffect(() => {
    if (inboxLoading) return
    const url = new URL(window.location.href)
    const id = url.searchParams.get('gochatCall')
    if (!id || !chats.some(chat => chat.id === id)) return
    openCallConversation.current(id)
    url.searchParams.delete('gochatCall')
    window.history.replaceState(window.history.state, '', url)
  }, [inboxLoading, chats])

  async function loadOlder() {
    const id = selectedRef.current
    const first = messages[0]
    if (!id || !first || loadingOlder) return
    setLoadingOlder(true)
    const result = await supabase.rpc('chat_messages_before', {
      p_conversation_id: id, p_before_at: first.createdAt, p_before_id: first.id, p_limit: 100,
    })
    setLoadingOlder(false)
    if (selectedRef.current !== id) return
    if (result.error) { setError(result.error.message); return }
    const items = (result.data ?? []) as Message[]
    if (messageScroll.current) scrollAnchor.current = { height: messageScroll.current.scrollHeight, top: messageScroll.current.scrollTop }
    hasOlder.current = items.length === 100
    setOlderAvailable(hasOlder.current)
    setMessages(current => {
      const ids = new Set(current.map(message => message.id))
      return [...items.filter(message => !ids.has(message.id)), ...current]
    })
    void signFiles(items.flatMap(message => message.kind === 'image' && message.attachmentPath ? [message.attachmentPath] : []))
  }

  async function setMessagePin(messageId: string, duration: PinDuration) {
    const id = selectedRef.current
    if (!id) return
    setPinDialog(null)
    const result = await supabase.rpc('chat_set_message_pin', { p_message_id: messageId, p_duration: duration })
    if (result.error) { setError(result.error.message); return }
    await Promise.all([refreshPins(id), loadInbox(id), fetchLatest(id)])
  }

  const canPinMessages = active?.kind !== 'group' || !!active.members.find(member => member.id === me.id)?.admin || groupSettingsAllowed === true
  const canEditGroup = !!active?.members.find(member => member.id === me.id)?.admin || groupSettingsAllowed === true

  async function retryGroupSettings() {
    if (!selected || pinPermissionPending) return
    setPinPermissionPending(true)
    setGroupSettingsError(null)
    const posting = await supabase.rpc('chat_group_posting_permission', { p_conversation_id: selected })
    if (selectedRef.current === selected && !posting.error && typeof posting.data === 'boolean') setPostingAllowed(posting.data)
    const result = await supabase.rpc('chat_group_settings_permission', { p_conversation_id: selected })
    if (selectedRef.current === selected) {
      if (!result.error && typeof result.data === 'boolean') setGroupSettingsAllowed(result.data)
      else setGroupSettingsError('Unable to load group permissions. Please try again.')
    }
    setPinPermissionPending(false)
  }

  async function updateGroupPostingPermission(allowed: boolean) {
    if (!selected || pinPermissionPending) return
    setPinPermissionPending(true)
    const result = await supabase.rpc('chat_set_group_posting_permission', { p_conversation_id: selected, p_allowed: allowed })
    setPinPermissionPending(false)
    if (result.error) { setError(result.error.message); return }
    if (selectedRef.current === selected) setPostingAllowed(allowed)
    await loadInbox(selected)
  }

  async function updateGroupPinPermission(allowed: boolean) {
    if (!selected || pinPermissionPending) return
    setPinPermissionPending(true)
    const result = await supabase.rpc('chat_set_group_settings_permission', { p_conversation_id: selected, p_allowed: allowed })
    setPinPermissionPending(false)
    if (result.error) { setError(result.error.message); return }
    if (selectedRef.current === selected) setGroupSettingsAllowed(allowed)
    await loadInbox(selected)
  }

  async function jumpToPinned(messageId: string) {
    const target = pins.find(pin => pin.message.id === messageId)?.message
    if (target) await jumpToMessage(messageId, target)
  }

  function jumpToReply(message: Message) {
    const source = replySourceFor(message)
    if (source) void jumpToMessage(source.id, source)
  }

  async function jumpToMessage(messageId: string, target: Pick<Message, 'id' | 'createdAt'>) {
    const id = selectedRef.current
    if (!id || !target) return
    nearBottom.current = false
    const current = messagesRef.current
    if (!current.some(message => message.id === messageId)) {
      let first = current.find(message => !message.delivery)
      const loaded: Message[] = []
      while (first && (first.createdAt > target.createdAt || first.createdAt === target.createdAt && first.id > target.id)) {
        const result = await supabase.rpc('chat_messages_before', {
          p_conversation_id: id, p_before_at: first.createdAt, p_before_id: first.id, p_limit: 100,
        })
        if (selectedRef.current !== id) return
        if (result.error) { setError(result.error.message); return }
        const page = (result.data ?? []) as Message[]
        if (!page.length || page[0].id === first.id) break
        loaded.unshift(...page)
        first = page[0]
        if (page.some(message => message.id === messageId)) break
      }
      if (!loaded.some(message => message.id === messageId)) { setError('This message is no longer available.'); return }
      setMessages(existing => {
        const ids = new Set(existing.map(message => message.id))
        return [...loaded.filter(message => !ids.has(message.id)), ...existing].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      })
      void signFiles(loaded.flatMap(message => message.kind === 'image' && message.attachmentPath ? [message.attachmentPath] : []))
    }
    setJumpTarget(messageId)
    return true
  }

  useLayoutEffect(() => {
    if (!jumpTarget || !messageScroll.current) return
    const container = messageScroll.current
    const element = container.querySelector<HTMLElement>(`[data-gochat-message-id="${CSS.escape(jumpTarget)}"]`)
    if (!element) return
    const top = element.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
    container.scrollTo({ top: top - (container.clientHeight - element.offsetHeight) / 2, behavior: 'smooth' })
    setHighlighted(jumpTarget)
    setJumpTarget(null)
  }, [jumpTarget, messages])

  useEffect(() => {
    if (!highlighted) return
    const timer = window.setTimeout(() => setHighlighted(null), 580)
    return () => window.clearTimeout(timer)
  }, [highlighted])

  async function reconcileDeletedMessages(id: string) {
    if (selectedRef.current !== id) return
    const ids = [...new Set([...messagesRef.current.map(message => message.id), ...Object.keys(replySources), ...mentionTargets.map(target => target.message_id)])]
    for (let index = 0; index < ids.length; index += 200) {
      const result = await supabase.rpc('chat_deleted_message_ids', {
        p_conversation_id: id, p_message_ids: ids.slice(index, index + 200),
      })
      if (selectedRef.current !== id) return
      if (!result.error) {
        const deleted = (result.data ?? []) as string[]
        applyDeletedMessages(deleted)
        if (deleted.length) {
          const removed = new Set(deleted)
          setMentionTargets(current => current.filter(target => !removed.has(target.message_id)))
          deleted.forEach(messageId => unreadBelow.current.delete(messageId))
        }
      }
    }
  }

  function forgetPersonalChat(id: string) {
    if (selectedRef.current === id) {
      setInfo(false)
      openConversation(null, true)
    }
    saveDraft(id, null)
    delete draftSortTimes.current[id]
    delete pendingMessages.current[id]
    setChats(current => current.filter(chat => chat.id !== id))
    void Promise.allSettled([
      chatOutbox.list(me.id).then(entries => Promise.all(entries.filter(entry => entry.conversationId === id).map(entry => chatOutbox.remove(entry.id)))),
      fileOutbox.list(me.id).then(entries => Promise.all(entries.filter(entry => entry.conversationId === id).map(entry => fileOutbox.remove(entry.id))))
    ]).then(results => {
      if (results.some(result => result.status === 'rejected')) setError('Chat deleted, but some local copies could not be cleared.')
    })
  }

  function reconcileVisibleMessages(id: string) {
    if (selectedRef.current !== id) return
    const loadedIds = messagesRef.current.filter(message => !message.delivery).map(message => message.id)
    for (let index = 0; index < loadedIds.length; index += 200) {
      const batch = loadedIds.slice(index, index + 200)
      void supabase.from('chat_messages').select('id').eq('conversation_id', id).in('id', batch).then(result => {
        if (result.error || selectedRef.current !== id) return
        const visible = new Set((result.data ?? []).map(row => row.id as string))
        const missing = new Set(batch.filter(messageId => !visible.has(messageId)))
        if (missing.size) setMessages(current => current.filter(message => !missing.has(message.id)))
      })
    }
  }

  useChatEvents(supabase, me.id, event => {
    if (event.event_kind === 'call') return
    const id = event.conversation_id
    if (event.event_kind === 'personal_chat_deleted' && id) {
      forgetPersonalChat(id)
      void loadInbox(id)
      return
    }
    if (event.event_kind === 'personal_history_cleared' && id) {
      reconcileVisibleMessages(id)
      void refreshPins(id)
      void loadInbox(id)
      return
    }
    if (event.event_kind === 'personal_message_hidden' && event.message_id) {
      if (id && id === selectedRef.current) {
        const hiddenId = event.message_id
        setMessages(current => current.filter(message => message.id !== hiddenId))
        void refreshPins(id)
      }
      void loadInbox(id ?? undefined)
      return
    }
    if (!id) {
      const selectedId = selectedRef.current
      void loadInbox()
      if (selectedId) void supabase.rpc('chat_inbox_item', { p_conversation_id: selectedId }).then(result => {
        if (!result.error && !result.data && selectedRef.current === selectedId) openConversation(null, true)
      })
      return
    }
    if (event.event_kind === 'message_batch_deleted') {
      if (id === selectedRef.current) {
        void reconcileDeletedMessages(id)
        void refreshPins(id)
      }
      void loadInbox(id)
      return
    }
    if (event.event_kind === 'group_history_cleared') {
      if (id === selectedRef.current) {
        setMessages([])
        setMentionTargets([])
        unreadBelow.current.clear()
        setScrollControls({ far: false, count: 0 })
        setOlderAvailable(false)
        void fetchLatest(id)
        void refreshPins(id)
      }
      void loadInbox(id)
      return
    }
    if (event.event_kind === 'membership' && id === selectedRef.current) {
      void supabase.rpc('chat_inbox_item', { p_conversation_id: id }).then(result => {
        if (!result.error && !result.data && selectedRef.current === id) {
          openConversation(null, true)
          saveDraft(id, null)
          void loadInbox()
        }
      })
    }
    if (event.event_kind === 'membership' || event.event_kind === 'conversation') refreshMessageDetails(id)
    if (id === selectedRef.current && (event.event_kind === 'conversation' || event.event_kind === 'message')) void refreshPins(id)
    if (id === selectedRef.current && event.event_kind === 'conversation' && active?.kind === 'group') {
      void supabase.rpc('chat_group_posting_permission', { p_conversation_id: id }).then(result => {
        if (selectedRef.current === id && !result.error && typeof result.data === 'boolean') setPostingAllowed(result.data)
      })
      void supabase.rpc('chat_group_settings_permission', { p_conversation_id: id }).then(result => {
        if (selectedRef.current === id && !result.error && typeof result.data === 'boolean') setGroupSettingsAllowed(result.data)
      })
    }
    if (event.event_kind === 'receipts') {
      setReceiptVersion(version => version + 1)
      refreshMessageDetails(id)
      const ids = new Set(selectedRef.current === id
        ? messagesRef.current.filter(message => message.senderId === me.id).map(message => message.id) : [])
      if (event.message_id) ids.add(event.message_id)
      if (ids.size) void supabase.rpc('chat_receipt_summary', {
        p_conversation_id: id, p_message_ids: [...ids],
      }).then(({ data, error }) => {
        if (error) return
        const rows = (data ?? []) as (Receipt & { message_id: string })[]
        if (selectedRef.current === id) setReceipts(current => mergeChatReceipts(current, rows))
        setPreviewDetails(current => {
          const preview = current[id]
          const receipt = rows.find(row => row.message_id === preview?.messageId)
          return preview && receipt && (!preview.receipt || receipt.read_count >= preview.receipt.read_count && receipt.delivered >= preview.receipt.delivered)
            ? { ...current, [id]: { ...preview, receipt } } : current
        })
      })
      return
    }
    if (event.event_kind === 'typing') {
      if (!event.actor_id) return
      const actor = chats.find(chat => chat.id === id)?.members.find(person => person.id === event.actor_id)
      if (!actor) return
      setTypingActors(current => {
        const next = { ...current }
        const key = id + ':' + actor.id
        delete next['fallback:' + id + ':' + actor.name]
        if (event.is_typing) next[key] = { name: actor.name, conversationId: id, until: Date.now() + 5000 }
        else delete next[key]
        return next
      })
      return
    }
    void loadInbox(id)
    if (id === selectedRef.current && event.event_kind !== 'state') {
      if (event.event_kind === 'message' && event.message_id) void fetchOne(id, event.message_id)
      else void fetchLatest(id)
    }
  }, () => {
    setReceiptVersion(version => version + 1)
    void loadInbox()
    const id = selectedRef.current
    if (id) {
      // Reconcile personal deletions and clear markers after missed realtime events.
      reconcileVisibleMessages(id)
      void reconcileDeletedMessages(id)
      refreshMessageDetails(id)
      void refreshPins(id)
      void fetchLatest(id)
      void supabase.rpc('chat_typing_now', { p_conversation_id: id }).then(result => {
        if (result.error || selectedRef.current !== id) return
        setTypingActors(current => {
          const next = { ...current }
          for (const name of (result.data ?? []) as string[]) {
            if (!Object.values(next).some(actor => actor.conversationId === id && actor.name === name)) {
              next['fallback:' + id + ':' + name] = { name, conversationId: id, until: Date.now() + 5000 }
            }
          }
          return next
        })
      })
    }
  })

  useEffect(() => {
    if (!Object.keys(typingActors).length) return
    const timer = window.setTimeout(() => {
      setTypingActors(current => Object.fromEntries(Object.entries(current).filter(([, actor]) => actor.until > Date.now())))
    }, Math.max(0, Math.min(...Object.values(typingActors).map(actor => actor.until)) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [typingActors])

  const lastTyping = useRef(0)
  useEffect(() => {
    if (!selected) return
    refreshMessageDetails(selected)
    const id = selected
    async function openAtUnread() {
      await mentionOpening.current
      if (selectedRef.current !== id) return
      if (unreadOpening.current !== id) { await fetchLatest(id); return }
      unreadOpening.current = null
      const boundary = await supabase.rpc('chat_unread_boundary', { p_conversation_id: id })
      if (selectedRef.current !== id) return
      const row = (boundary.data as { first_id: string | null; unread_count: number }[] | null)?.[0]
      if (boundary.error || !row?.first_id || !Number(row.unread_count)) { await fetchLatest(id); return }
      let page = await supabase.rpc('chat_messages_page', { p_conversation_id: id })
      let items = (page.data ?? []) as Message[]
      const latest = items.at(-1)
      while (!page.error && items.length && !items.some(message => message.id === row.first_id) && items.length >= 100) {
        const first = items[0]
        page = await supabase.rpc('chat_messages_before', {
          p_conversation_id: id, p_before_at: first.createdAt, p_before_id: first.id, p_limit: 100
        })
        const older = (page.data ?? []) as Message[]
        if (!older.length || older[0].id === first.id) break
        items = [...older, ...items]
        if (older.length < 100) break
      }
      if (selectedRef.current !== id) return
      if (page.error) { await fetchLatest(id); return }
      if (!items.some(message => message.id === row.first_id)) { await fetchLatest(id); return }
      nearBottom.current = false
      unreadBelow.current = new Set(items.filter(message =>
        (message.createdAt > (items.find(item => item.id === row.first_id)?.createdAt ?? '') || message.id === row.first_id) &&
        message.senderId !== me.id && message.kind !== 'system' && !message.deletedAt).map(message => message.id))
      unreadScrollTarget.current = row.first_id
      setUnreadDivider({ id: row.first_id, count: Number(row.unread_count) })
      setLoadedConversation(id)
      setMessages(items)
      hasOlder.current = items.length >= 100
      setOlderAvailable(hasOlder.current)
      void signFiles(items.flatMap(message => message.kind === 'image' && message.attachmentPath ? [message.attachmentPath] : []))
      for (let index = 0; index < items.length; index += 100) {
        void syncReceipts(id, items.slice(index, index + 100))
      }
      if (latest) void markReadThrough(id, latest)
    }
    void openAtUnread().catch(() => { if (selectedRef.current === id) void fetchLatest(id) })
    return () => { void supabase.rpc('chat_set_typing', { p_conversation_id: selected, p_typing: false }); lastTyping.current = 0 }
  }, [selected, supabase, fetchLatest, refreshMessageDetails, signFiles, syncReceipts, markReadThrough, me.id])

  useEffect(() => {
    if (!selected) return
    if (!draft.trim()) {
      if (lastTyping.current) {
        void supabase.rpc('chat_set_typing', { p_conversation_id: selected, p_typing: false })
        lastTyping.current = 0
      }
      return
    }
    if (Date.now() - lastTyping.current >= 2000) {
      lastTyping.current = Date.now()
      void supabase.rpc('chat_set_typing', { p_conversation_id: selected, p_typing: true })
    }
    const stop = window.setTimeout(() => {
      void supabase.rpc('chat_set_typing', { p_conversation_id: selected, p_typing: false })
      lastTyping.current = 0
    }, 2500)
    return () => window.clearTimeout(stop)
  }, [selected, draft, supabase])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  const latestFiles = useMemo(() => {
    const result = new Map<string, FileEntry>()
    for (const entry of fileEntries) {
      const previous = result.get(entry.conversationId)
      if (!previous || previous.createdAt < entry.createdAt) result.set(entry.conversationId, entry)
    }
    return result
  }, [fileEntries])
  const visible = chats.filter(c => (c.kind !== 'direct' || !!c.lastMessage || latestFiles.has(c.id) || !!drafts.current[c.id]?.text.trim()) && (!search || chatName(c, me.id).toLowerCase().includes(search.toLowerCase())) && (
    filter === 'all' || filter === 'unread' && c.unread > 0 || filter === 'team' && c.audience === 'staff' || filter === 'clients' && c.audience === 'client'
  )).sort((a, b) => {
    const time = (chat: Chat) => Math.max(Date.parse(chat.updatedAt) || 0, Date.parse(chat.reactionPreview?.createdAt ?? '') || 0, Date.parse(latestFiles.get(chat.id)?.createdAt ?? '') || 0)
    const draftTime = (chat: Chat) => draftSortTimes.current[chat.id] ?? 0
    return (Date.parse(b.pinnedAt ?? '') || 0) - (Date.parse(a.pinnedAt ?? '') || 0)
      || Math.max(time(b), draftTime(b)) - Math.max(time(a), draftTime(a))
  })
  useEffect(() => {
    let live = true
    void getClientProfileImageUrls(creatableClients.flatMap(client => client.imagePath ? [client.imagePath] : []))
      .then(urls => { if (live) setCompanyImageUrls(urls) })
    return () => { live = false }
  }, [creatableClients])
  const companyImages = useMemo(() => new Map(creatableClients.map(client =>
    [client.id, client.imagePath ? companyImageUrls[client.imagePath] ?? null : null])), [creatableClients, companyImageUrls])
  const companyNames = useMemo(() => new Map([...Object.entries(directoryCompanies), ...creatableClients.map(client => [client.id, client.name] as const)]), [directoryCompanies, creatableClients])
  const withCompanyName = useCallback((person: Person): Person => ({
    ...person,
    companyImageUrl: person.clientId ? companyImages.get(person.clientId) ?? null : null,
    companyName: person.role === 'client' && person.clientId ? companyNames.get(person.clientId) ?? null : null,
  }), [companyNames, companyImages])
  const displayDirectory = useMemo(() => directory.map(withCompanyName), [directory, withCompanyName])
  const forwardingMessage = forwardId ? messages.find(message => message.id === forwardId) : undefined
  const forwardingFile = forwardingMessage?.attachmentPath ? forwardingMessage : undefined
  const fileForwardRecipients = useMemo<FileForwardRecipient[]>(() => {
    const seen = new Set<string>()
    const existing: FileForwardRecipient[] = []
    for (const chat of [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
      if (chat.kind === 'group') {
        existing.push({
          key: chat.id, chatId: chat.id, personId: null, name: chat.title,
          avatar: chatAvatarPerson(chat, me.id, signedUrls).avatar, group: true, recent: true,
          subtitle: chat.members.map(member => member.id === me.id ? 'You' : member.name).join(', '),
        })
      } else {
        const person = chat.members.find(member => member.id !== me.id)
        if (!person) continue
        seen.add(person.id)
        existing.push({
          key: person.id, chatId: chat.id, personId: person.id, name: person.name,
          avatar: person.avatar, role: person.role, group: false, recent: true,
          subtitle: person.companyName || person.role.replaceAll('_', ' '),
        })
      }
    }
    return [...existing, ...displayDirectory.filter(person => person.id !== me.id && !seen.has(person.id)).map(person => ({
      key: person.id, chatId: null, personId: person.id, name: person.name, avatar: person.avatar,
      role: person.role, group: false, recent: false,
      subtitle: person.companyName || person.role.replaceAll('_', ' '),
    }))]
  }, [chats, displayDirectory, me.id, signedUrls])

  async function forwardFile(recipients: FileForwardRecipient[], caption: string) {
    if (!forwardId || !forwardingFile || forwardBusy || !recipients.length) return
    setForwardBusy(true)
    setFileForwardError(null)
    try {
      const destinations: string[] = []
      for (const recipient of recipients) {
        if (recipient.chatId) destinations.push(recipient.chatId)
        else if (recipient.personId) {
          const direct = await supabase.rpc('chat_start_direct', { p_other: recipient.personId })
          if (direct.error) throw direct.error
          if (!direct.data) throw new Error('Recipient unavailable')
          destinations.push(direct.data as string)
        } else throw new Error('Recipient unavailable')
      }
      const result = await supabase.rpc('chat_forward_file', {
        p_message_id: forwardId, p_to: [...new Set(destinations)], p_caption: caption,
      })
      if (result.error) throw result.error
      setForwardId(null)
      setForwardBatch([])
      await loadInbox()
      if (selected && destinations.includes(selected)) await fetchLatest(selected)
    } catch (error) {
      setFileForwardError(error && typeof error === 'object' && 'message' in error
        ? String(error.message) : 'Could not forward the file. Please try again.')
    } finally { setForwardBusy(false) }
  }

  async function forwardMessage(recipients: FileForwardRecipient[], caption: string) {
    if (!forwardId || forwardBusy || !recipients.length) return
    setForwardBusy(true)
    setFileForwardError(null)
    try {
      const sourceIds = forwardBatch.length ? forwardBatch : [forwardId]
      const destinations: string[] = []
      for (const recipient of recipients) {
        let chatId = recipient.chatId
        if (!chatId && recipient.personId) {
          const direct = await supabase.rpc('chat_start_direct', { p_other: recipient.personId })
          if (direct.error) throw direct.error
          chatId = direct.data as string
        }
        if (!chatId) throw new Error('Recipient unavailable')
        destinations.push(chatId)
      }
      for (const chatId of new Set(destinations)) for (const sourceId of sourceIds) {
        const progressKey = `${sourceId}:${chatId}`
        let progress = forwardedText.current.get(progressKey)
        if (!progress) {
          const result = await supabase.rpc('chat_forward', { p_message_id: sourceId, p_to: chatId })
          if (result.error) throw result.error
          progress = { captionId: crypto.randomUUID(), captionSent: false }
          forwardedText.current.set(progressKey, progress)
        }
        if (sourceIds.length === 1 && caption.trim() && !progress.captionSent) {
          const result = await supabase.rpc('chat_send_message', {
            p_conversation_id: chatId, p_body: caption.trim(), p_reply_to: null, p_message_id: progress.captionId,
          })
          if (result.error) throw result.error
          progress.captionSent = true
        }
      }
      setForwardId(null)
      setForwardBatch([])
      await loadInbox()
      if (selected) await fetchLatest(selected)
    } catch (error) {
      setFileForwardError(error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error
        ? String(error.message) : 'Could not forward this message. Please try again.')
    } finally {
      setForwardBusy(false)
    }
  }
  const searchContacts = search.trim() && (filter === 'all' || filter === 'team' || filter === 'clients')
    ? displayDirectory.filter(person => person.id !== me.id
      && (filter !== 'team' || person.role !== 'client')
      && (filter !== 'clients' || person.role === 'client')
      && person.name.toLowerCase().includes(search.trim().toLowerCase())
      && !chats.some(chat => chat.kind === 'direct' && chat.lastMessage && chat.members.some(member => member.id === person.id)))
    : []
  const groupCandidates = groupAudience === 'staff'
    ? displayDirectory.filter(p => p.role !== 'client')
    : clientGroupCandidates.map(withCompanyName)

  async function startDirect(person: Person, privateReply?: Message) {
    if (busy) return
    setBusy(true)
    const result = await supabase.rpc('chat_start_direct', { p_other: person.id })
    if (result.error) { setBusy(false); setError(result.error.message); return }
    await loadInbox(); openConversation(result.data as string); setNewPanel(null)
    if (privateReply) {
      setReply({ ...privateReply, senderRole: person.role })
      setEditId(null)
      window.requestAnimationFrame(() => composerInput.current?.focus())
    }
    setBusy(false)
  }
  async function openGroupMemberContact(personId: string) {
    if (!active || active.kind !== 'group') return
    const conversationId = active.id
    try {
      const { data, error: failure } = await supabase.rpc('chat_manage_members_view', { p_conversation_id: conversationId })
      if (failure || !Array.isArray(data)) throw new Error(failure?.message || 'Unable to load contact info.')
      const member = (data as GoChatManagedMember[]).find(item => item.id === personId)
      if (!member) throw new Error('This member is no longer in the group.')
      if (selectedRef.current === conversationId) setManageContact(member)
    } catch (failure) {
      showErrorToast(failure instanceof Error ? failure.message : 'Unable to load contact info.')
    }
  }
  async function createGroup() {
    if (busy || !groupMembers.length || !groupTitle.trim()) return
    if (groupPhoto && (!['image/jpeg','image/png','image/webp','image/gif'].includes(groupPhoto.type) || groupPhoto.size < 1 || groupPhoto.size > 26214400)) { setError('Choose a group image up to 25 MB.'); return }
    setBusy(true)
    const result = await supabase.rpc('chat_create_group', { p_title: groupTitle, p_client_id: groupAudience === 'client' ? groupClient : null, p_member_ids: groupMembers })
    if (result.error) { setError(result.error.message); setBusy(false); return }
    const groupId = result.data as string
    let imageError: string | null = null
    if (groupPhoto) {
      const path = `${groupId}/${me.id}/${crypto.randomUUID()}`
      const uploaded = await supabase.storage.from('chat-files').upload(path, groupPhoto, { contentType: groupPhoto.type, upsert: false })
      if (uploaded.error) imageError = uploaded.error.message
      else {
        const saved = await supabase.rpc('chat_set_group_image', { p_conversation_id: groupId, p_path: path })
        if (saved.error) { await supabase.storage.from('chat-files').remove([path]); imageError = saved.error.message }
      }
    }
    await loadInbox(); openConversation(groupId); setNewPanel(null); setGroupTitle(''); setGroupMembers([]); setGroupPhoto(null)
    showGroupCreatedToast()
    if (imageError) setError(`Group created, but its image was not saved: ${imageError}`)
    setBusy(false)
  }
  async function send() {
    if (!active || !draft.trim()) return
    const conversationId = active.id
    const normalized = trimMentionText(draft, draftMentions)
    if (editId) {
      const result = await supabase.rpc('chat_edit_text_preview', {
        p_message_id: editId, p_body: normalized.body, p_mentions: normalized.mentions, p_preview_disabled: !!draftLink && dismissedPreview === draftLink,
      })
      if (result.error) { setError(result.error.message); return }
      if (selectedRef.current === conversationId) {
        saveDraft(conversationId, null)
        setDraft(''); setDraftMentions([]); setMention(null); setReply(null); setEditId(null)
        void fetchLatest(conversationId)
      }
      return
    }
    const message: Message = {
      id: crypto.randomUUID(), senderId: me.id, senderName: null, kind: 'text',
      body: normalized.body, mentions: normalized.mentions, linkPreviewDisabled: !!draftLink && dismissedPreview === draftLink, replyTo: reply?.id ?? null, createdAt: new Date().toISOString(),
      deletedAt: null, delivery: 'sending',
    }
    if (reply?.privateGroup) {
      setPrivateReplies(current => ({ ...current, [message.id]: {
        messageId: message.id, label: `${reply.senderName || 'Unknown sender'} · ${reply.privateGroup}`,
        text: reply.body || reply.attachmentName || (reply.kind === 'image' ? 'Photo' : 'Document'),
      } }))
    }
    try {
      await chatOutbox.put({ id: message.id, profileId: me.id, conversationId, body: message.body, mentions: message.mentions, linkPreviewDisabled: message.linkPreviewDisabled,
        replyTo: message.replyTo, createdAt: message.createdAt })
    } catch {
      setError('Could not save the message on this device. Please try again.')
      return
    }
    if (selectedRef.current === conversationId) setMessages(current => [...current, message])
    pendingMessages.current[conversationId] = [...(pendingMessages.current[conversationId] ?? []), message]
    if (selectedRef.current === conversationId && draftTextRef.current === draft) {
      saveDraft(conversationId, null)
      setDismissedPreview(null)
      setDraft(''); setDraftMentions([]); setReply(null); setEditId(null); setMention(null)
    } else if (drafts.current[conversationId]?.text === draft) {
      saveDraft(conversationId, null)
    }
    void deliverMessage(conversationId, message)
  }

  async function deliverMessage(conversationId: string, message: Message) {
    if (sendingIds.current.has(message.id) || !navigator.onLine) return
    sendingIds.current.add(message.id)
    let failed = false
    let permanent = false
    try {
      const result = await sendGoChatText(supabase, { ...message, conversationId })
      failed = Boolean(result.error)
      permanent = isPermanentTextError(result)
    } catch { failed = true }
    sendingIds.current.delete(message.id)
    if (failed) {
      if (!permanent) return
      await chatOutbox.put({ id: message.id, profileId: me.id, conversationId, body: message.body, mentions: message.mentions, linkPreviewDisabled: message.linkPreviewDisabled,
        replyTo: message.replyTo, createdAt: message.createdAt, failed: true }).catch(() => {})
      pendingMessages.current[conversationId] = (pendingMessages.current[conversationId] ?? []).map(item =>
        item.id === message.id ? { ...item, delivery: 'failed' } : item)
      if (selectedRef.current !== conversationId) return
      setMessages(current => current.map(item => item.id === message.id ? { ...item, delivery: 'failed' } : item))
      setError('Message could not be sent. Use Retry to try again.')
    } else {
      await chatOutbox.remove(message.id).catch(() => {})
      pendingMessages.current[conversationId] = (pendingMessages.current[conversationId] ?? []).filter(item => item.id !== message.id)
      if (selectedRef.current !== conversationId) return
      void fetchOne(conversationId, message.id)
      void loadInbox(conversationId)
    }
  }

  async function retryMessage(message: Message) {
    const id = selectedRef.current
    if (!id) return
    const retry = { ...message, delivery: 'sending' as const }
    try {
      await chatOutbox.put({ id: message.id, profileId: me.id, conversationId: id, body: message.body, mentions: message.mentions, linkPreviewDisabled: message.linkPreviewDisabled,
        replyTo: message.replyTo, createdAt: message.createdAt })
    } catch { setError('Could not save the message on this device.'); return }
    setError('')
    pendingMessages.current[id] = (pendingMessages.current[id] ?? []).map(item => item.id === message.id ? retry : item)
    setMessages(current => current.map(item => item.id === message.id ? retry : item))
    void deliverMessage(id, retry)
  }

  const restoreOutbox = useRef<() => void>(() => {})
  restoreOutbox.current = () => {
    void chatOutbox.list(me.id).then(entries => {
      for (const entry of entries) {
        const message: Message = { id: entry.id, senderId: me.id, senderName: null, kind: 'text',
          body: entry.body, mentions: entry.mentions, linkPreviewDisabled: entry.linkPreviewDisabled, replyTo: entry.replyTo, createdAt: entry.createdAt, deletedAt: null,
          delivery: entry.failed ? 'failed' : 'sending' }
        const pending = pendingMessages.current[entry.conversationId] ?? []
        if (!pending.some(m => m.id === entry.id)) {
          pendingMessages.current[entry.conversationId] = [...pending, message]
          if (selectedRef.current === entry.conversationId) setMessages(current =>
            current.some(m => m.id === entry.id) ? current : [...current, message])
        }
      }
    }).catch(() => setError('Could not access the local message queue.'))
  }
  useEffect(() => {
    const flush = () => { restoreOutbox.current() }
    const sessionRequired = () => setError('Your session has expired. Sign in again to send pending messages.')
    const sent = (event: Event) => {
      const entry = (event as CustomEvent<{ id: string; conversationId: string; profileId: string }>).detail
      if (entry.profileId !== me.id) return
      pendingMessages.current[entry.conversationId] = (pendingMessages.current[entry.conversationId] ?? []).filter(m => m.id !== entry.id)
      if (selectedRef.current === entry.conversationId) void fetchOne(entry.conversationId, entry.id)
      void loadInbox(entry.conversationId)
    }
    const failed = (event: Event) => {
      const entry = (event as CustomEvent<{ id: string; profileId: string }>).detail
      if (entry.profileId !== me.id) return
      setMessages(current => current.map(m => m.id === entry.id ? { ...m, delivery: 'failed' } : m))
    }
    flush()
    window.addEventListener('online', flush)
    window.addEventListener('gochat-session-required', sessionRequired)
    window.addEventListener('gochat-outbox-sent', sent)
    window.addEventListener('gochat-outbox-failed', failed)
    const timer = window.setInterval(flush, 15000)
    return () => {
      window.removeEventListener('online', flush)
      window.removeEventListener('gochat-session-required', sessionRequired)
      window.removeEventListener('gochat-outbox-sent', sent)
      window.removeEventListener('gochat-outbox-failed', failed)
      window.clearInterval(timer)
    }
  }, [me.id, fetchOne, loadInbox])
  async function preference(action: string) {
    if (!active) return
    const result = await supabase.rpc('chat_set_preference', { p_conversation_id: active.id, p_action: action })
    if (result.error) setError(result.error.message)
    else { await loadInbox(); if (action === 'clear') setMessages([]) }
    setMenu(false)
  }
  async function readChatHistory(id: string): Promise<Message[]> {
    const all: Message[] = []
    let before: Message | undefined
    while (true) {
      const { data, error: historyError } = await supabase.rpc('chat_messages_before', {
        p_conversation_id: id, p_before_at: before?.createdAt ?? null, p_before_id: before?.id ?? null, p_limit: 200,
      })
      if (historyError) throw historyError
      const page = (data ?? []) as Message[]
      if (!page.length || page[0].id === before?.id) break
      all.unshift(...page)
      if (page.length < 200) break
      before = page[0]
    }
    return all
  }
  async function handleChatMenu(action: string) {
    if (!active) return
    setMenu(false)
    if (action === 'info') { setMessageInfoId(null); setInfo(true); return }
    if (action === 'search' || action === 'theme') { setContactSearch(false); setMenuDialog(action); return }
    if (action === 'add-member') { setAddingMember(true); return }
    if (action === 'close') { openConversation(null); return }
    if (action === 'export') {
      setExportChatId(active.id)
      return
    }
    if (action === 'leave') {
      setExitGroup({ id: active.id, title: active.title })
      return
    }
    if (action === 'clear') {
      if (active.kind !== 'group' || active.members.find(member => member.id === me.id)?.admin) setClearChatId(active.id)
      return
    }
    if (action === 'delete-chat' && active.kind === 'direct') {
      setDeleteChat({ id: active.id, title: chatName(active, me.id) })
      return
    }
    if (action === 'mute' || action === 'unmute' || action === 'pin' || action === 'unpin') await preference(action)
  }
  async function confirmExitGroup(group: { id: string; title: string }) {
    const response = await fetch('/api/gochat/groups/leave', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: group.id })
    })
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null
      return result?.error || 'Could not exit the group. Please try again.'
    }
    if (selectedRef.current === group.id) {
      setInfo(false)
      openConversation(null, true)
    }
    saveDraft(group.id, null)
    delete pendingMessages.current[group.id]
    setChats(current => current.filter(chat => chat.id !== group.id))
    const themes = { ...chatPrefs.themes }
    delete themes[group.id]
    saveChatPrefs({ ...chatPrefs, themes })
    // Remove only this profile's unsent local copies for this group.
    const cleanup = await Promise.allSettled([
      chatOutbox.list(me.id).then(entries => Promise.all(entries.filter(entry => entry.conversationId === group.id).map(entry => chatOutbox.remove(entry.id)))),
      fileOutbox.list(me.id).then(entries => Promise.all(entries.filter(entry => entry.conversationId === group.id).map(entry => fileOutbox.remove(entry.id))))
    ])
    if (cleanup.some(item => item.status === 'rejected')) setError('You left the group, but some local copies could not be cleared.')
    void loadInbox()
    return null
  }
  async function refreshMessages() {
    if (!active) return
    await fetchLatest(active.id)
    void loadInbox(active.id)
  }
  async function messageAction(id: string, action: 'delete' | 'react', emoji = '') {
    const result = action === 'delete' ? await supabase.rpc('chat_delete_message', { p_message_id: id }) : await supabase.rpc('chat_react', { p_message_id: id, p_emoji: emoji })
    if (result.error) setError(result.error.message)
    else {
      if (action === 'react' && emoji) setRecentReactions(current => [emoji, ...current.filter(item => item !== emoji)].slice(0, 24))
      await refreshMessages()
    }
    setMessageMenu(null)
  }
  function isFailedSend(message: Message) {
    return message.delivery === 'failed' || message.filePhase === 'failed'
  }
  function canSelectForDelete(message: Message) {
    return message.senderId === me.id && !message.deletedAt && message.kind !== 'system' &&
      (!message.delivery || isFailedSend(message))
  }
  async function removeFailedSend(id: string, conversationId: string) {
    if (fileEntries.some(entry => entry.id === id)) await fileOutbox.remove(id)
    else await chatOutbox.remove(id)
    pendingMessages.current[conversationId] = (pendingMessages.current[conversationId] ?? []).filter(item => item.id !== id)
    if (selectedRef.current === conversationId) setMessages(current => current.filter(item => item.id !== id))
  }
  function toggleDeleteSelection(id: string) {
    if (!displayMessages.some(message => message.id === id && message.senderId === me.id &&
      canSelectForDelete(message))) return
    setDeleteSelection(current => current === null ? null :
      current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  async function deleteSelectedMessages() {
    if (!active || !deleteSelection?.length || deletingSelection) return
    const conversationId = active.id
    const ids = deleteSelection.filter(id => displayMessages.some(message =>
      message.id === id && canSelectForDelete(message)))
    if (ids.length !== deleteSelection.length) {
      setDeleteConfirm(false)
      setDeleteSelection(null)
      setError('Some selected messages can no longer be deleted.')
      return
    }
    setDeletingSelection(true)
    try {
      const failedIds = ids.filter(id => displayMessages.some(message => message.id === id && isFailedSend(message)))
      // A lost acknowledgement can leave a saved message marked failed locally.
      // Resolve those IDs before deciding whether to delete for everyone.
      let savedFailedIds: string[] = []
      if (failedIds.length && navigator.onLine) {
        const saved = await supabase.from('chat_messages').select('id').eq('conversation_id', conversationId)
          .eq('sender_id', me.id).in('id', failedIds)
        if (saved.error) throw saved.error
        savedFailedIds = (saved.data ?? []).map(row => row.id as string)
      }
      const localIds = failedIds.filter(id => !savedFailedIds.includes(id))
      const serverIds = ids.filter(id => !localIds.includes(id))
      if (serverIds.length) {
        const result = await supabase.rpc(active.kind === 'group' ? 'chat_delete_own_group_messages' : 'chat_delete_own_direct_messages', {
          p_conversation_id: conversationId, p_message_ids: serverIds,
        })
        if (result.error) throw result.error
        applyDeletedMessages(serverIds)
      }
      for (const id of localIds) await removeFailedSend(id, conversationId)
      setDeleteConfirm(false)
      setDeleteSelection(null)
      void loadInbox(conversationId)
      void refreshPins(conversationId)
    } catch {
      if (selectedRef.current === conversationId) {
        setError('Could not delete the selected messages. Please try again.')
      }
    } finally {
      setDeletingSelection(false)
    }
  }
  function selectFiles(files: File[], mode: GoChatUploadMode, pasteDraft?: { text: string; caption: string }) {
    if (!active) return
    const valid = files.filter(file => validateFileSelection(file, mode))
    if (valid.length) {
      setInfo(false)
      setMessageInfoId(null)
      setMenu(false)
      setEmojiOpen(false)
      setSelection({ files: valid.slice(0, 100), mode, conversationId: active.id, draftToClear: pasteDraft?.text, initialCaption: pasteDraft?.caption })
    }
    setAttachOpen(false)
  }
  async function queueFiles(items: { file: File; caption: string }[]) {
    if (!selection) return false
    try {
      const now = Date.now()
      const durable = await fileOutbox.add(items.map(({ file, caption }, index) => ({
        id: crypto.randomUUID(), profileId: me.id, conversationId: selection.conversationId,
        file, caption, mode: selection.mode, createdAt: new Date(now + index).toISOString(),
      })))
      if (!durable) setError('Browser storage is unavailable. Keep this tab open until these files are sent.')
      if (selection.draftToClear !== undefined) {
        setDraft(value => value === selection.draftToClear ? '' : value)
        setMentionOpen(false)
      }
      setSelection(null)
      return true
    } catch {
      setError('Could not save these files locally. Check available browser storage and try again.')
      return false
    }
  }
  async function uploadGroupImage(file: File) {
    if (!active || active.kind !== 'group') return
    if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type) || file.size < 1 || file.size > 26214400) { setError('Choose an image up to 25 MB.'); return }
    const path = `${active.id}/${me.id}/${crypto.randomUUID()}`
    const uploaded = await supabase.storage.from('chat-files').upload(path, file, { contentType: file.type, upsert: false })
    if (uploaded.error) { setError(uploaded.error.message); return }
    const saved = await supabase.rpc('chat_set_group_image', { p_conversation_id: active.id, p_path: path })
    if (saved.error) { await supabase.storage.from('chat-files').remove([path]); setError(saved.error.message); return }
    await loadInbox()
  }
  async function openCamera() {
    setAttachOpen(false)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' } }, audio: false })
      cameraStream.current = stream
      setCameraReady(false)
      setCameraError('')
      setCameraOpen(true)
    } catch { setError('Camera access is unavailable. Allow camera access in your browser and try again.') }
  }
  function closeCamera() {
    cameraStream.current?.getTracks().forEach(track => track.stop())
    cameraStream.current = null
    setCameraReady(false)
    setCameraError('')
    setCameraOpen(false)
  }
  async function captureCamera() {
    const video = cameraVideo.current
    if (!video?.videoWidth || !video.videoHeight) { setError('Camera is still starting.'); return }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) { setError('Photo capture failed.'); return }
    closeCamera()
    selectFiles([new File([blob], 'camera.png', { type: 'image/png' })], 'media')
  }
  async function createPoll(settings: { multiple: boolean; hideNames: boolean; endsAt: string | null }) {
    if (!active) return
    const options = pollOptions.map(option => option.trim()).filter(Boolean)
    if (!pollQuestion.trim() || options.length < 2 || options.some(option => !option)) {
      setError('Enter a question and at least two options.')
      return
    }
    if (new Set(options.map(option => option.toLowerCase())).size !== options.length) {
      setError('Poll options must be different.')
      return
    }
    const result = await supabase.rpc('chat_create_poll', { p_conversation_id: active.id, p_question: pollQuestion.trim(), p_options: options,
      p_multiple_answers: settings.multiple, p_hide_voter_names: settings.hideNames, p_ends_at: settings.endsAt })
    if (result.error) setError(result.error.message)
    else { setPollOpen(false); setPollQuestion(''); setPollOptions(['','']); await refreshMessages() }
  }
  async function vote(id: string) {
    const result = await supabase.rpc('chat_vote', { p_option_id: id })
    if (result.error) setError(result.error.message)
    else await refreshMessages()
  }

  // The initial member additions share the creation transaction's timestamp.
  // Later membership changes remain visible as separate notices.
  const creationNotice = active?.kind === 'group'
    ? messages.find(message => message.kind === 'system' && message.body === 'created the group' && message.senderId === active.creatorId)
    : undefined
  const visibleMessages = messages.filter(message => !message.deletedAt || !hiddenDeleted.includes(message.id))
  const serverMessages = creationNotice
    ? visibleMessages.filter(message => !(message.kind === 'system' && message.senderId === creationNotice.senderId
      && message.createdAt === creationNotice.createdAt && message.body.startsWith('added ')))
    : visibleMessages
  const pendingFiles: Message[] = fileEntries.filter(entry => entry.conversationId === selected && !messages.some(m => m.id === entry.id)).map(entry => {
    const info = describeGoChatSelection(entry.file.name, entry.file.type, entry.mode)!
    return { id: entry.id, senderId: me.id, senderName: null, kind: info.kind, body: entry.caption,
      replyTo: null, createdAt: entry.createdAt, deletedAt: null, attachmentPath: 'local:' + entry.id,
      attachmentName: entry.file.name, attachmentType: info.type, attachmentSize: entry.file.size, localFile: entry.file,
      delivery: entry.failed ? 'failed' : 'sending',
      filePhase: entry.failed ? 'failed' : typeof navigator !== 'undefined' && !navigator.onLine
        ? 'waiting' : fileOutbox.state(entry.id)?.phase ?? 'waiting' }
  })
  const displayMessages = [...serverMessages, ...pendingFiles].filter(message => !(message.kind === 'system' && message.body === 'unpinned a message')).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const messageDays: { date: string; indices: number[] }[] = []
  displayMessages.forEach((message, index) => {
    const date = new Date(message.createdAt).toDateString()
    const lastDay = messageDays[messageDays.length - 1]
    if (lastDay?.date === date) lastDay.indices.push(index)
    else messageDays.push({ date, indices: [index] })
  })

  useEffect(() => {
    let live = true
    let revision = 0
    const update = () => {
      const request = ++revision
      void fileOutbox.list(me.id).then(entries => {
        if (!live || request !== revision) return
        setFileEntries(old => entries.map(entry => {
          const previous = old.find(item => item.id === entry.id)
          return previous ? { ...entry, file: previous.file } : entry
        }))
        setFileRevision(value => value + 1)
      }).catch(() => {})
    }
    const sent = (event: Event) => {
      const entry = (event as CustomEvent<FileEntry>).detail
      if (entry.profileId !== me.id) return
      if (selectedRef.current === entry.conversationId) void fetchLatest(entry.conversationId)
      void loadInbox(entry.conversationId)
    }
    update()
    window.addEventListener('gochat-file-outbox-changed', update)
    const progress = () => setFileRevision(value => value + 1)
    window.addEventListener('gochat-file-outbox-progress', progress)
    window.addEventListener('gochat-file-outbox-sent', sent)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      live = false
      window.removeEventListener('gochat-file-outbox-changed', update)
      window.removeEventListener('gochat-file-outbox-progress', progress)
      window.removeEventListener('gochat-file-outbox-sent', sent)
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [me.id, fetchLatest, loadInbox])

  useEffect(() => {
    if (!selection) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [selection])

  const inboxFilters = <div className="mt-2 flex gap-1.5 overflow-x-auto" aria-label="GoChat filters">
    {filters.map(f => <button key={f.key} type="button" aria-pressed={goChatView === 'chats' && filter === f.key}
      onClick={() => { setFilter(f.key); setGoChatView('chats'); setSelectedCallHistory(null) }}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${goChatView === 'chats' && filter === f.key ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0] text-[#47534d]'}`}>{f.label}</button>)}
    <button type="button" aria-pressed={goChatView === 'calls'} onClick={() => { setGoChatView('calls'); setSelectedCallHistory(null) }}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${goChatView === 'calls' ? 'border-[#1d4b40] bg-[#1d4b40] text-white' : 'border-[#d6dad0] text-[#47534d]'}`}>Calls</button>
  </div>

  return <div className="gochat-workspace relative flex h-[calc(100dvh-64px)] min-h-0 w-full touch-auto overflow-hidden bg-[#fdfdfa]">
    {callPicker && createPortal(<div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/35 p-4" onClick={() => setCallPicker(false)}>
      <div role="dialog" aria-modal="true" aria-label="New call" onClick={event => event.stopPropagation()} className="flex max-h-[75vh] w-full max-w-md flex-col rounded-2xl bg-[#fdfdfa] p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-medium">New call</h2><button type="button" aria-label="Close" onClick={() => setCallPicker(false)}><X size={20}/></button></div>
        <input autoFocus aria-label="Search people to call" placeholder="Search people" value={callPickerSearch} onChange={event => setCallPickerSearch(event.target.value)} className="form-field mb-3 h-10"/>
        <div className="min-h-0 overflow-y-auto">{directory.filter(person => person.id !== me.id && person.name.toLowerCase().includes(callPickerSearch.trim().toLowerCase())).map(person => <div key={person.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-black/5">
          <ChatAvatar person={{ name: person.name, avatar: person.avatar }}/>
          <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
          {(['video', 'voice'] as const).map(media => <button type="button" key={media} aria-label={media + ' call ' + person.name} title={media + ' call'} className="rounded-full p-2 hover:bg-black/5" onClick={() => { setCallPicker(false); setCallHistoryMedia(media); setCallHistoryPerson(person) }}>{media === 'video' ? <TbVideo size={20}/> : <TbPhone size={20}/>}</button>)}
        </div>)}</div>
      </div>
    </div>, document.body)}
    {(callHistoryConfirmId || callHistoryPerson) && (() => {
      const target = chats.find(chat => chat.id === callHistoryConfirmId)
      if (!target && !callHistoryPerson) return null
      const close = () => { setCallHistoryConfirmId(null); setCallHistoryPerson(null) }
      const confirm = async () => {
        if (target) { audioCalls?.current?.start(target, callHistoryMedia); close(); return }
        if (!callHistoryPerson) return
        const person = callHistoryPerson
        const result = await supabase.rpc('chat_start_direct', { p_other: person.id })
        if (result.error) { showErrorToast(result.error.message); return }
        audioCalls?.current?.start({ id: result.data as string, kind: 'direct', title: person.name, members: [
          { id: me.id, name: 'You', avatar: null }, person
        ] }, callHistoryMedia)
        close()
      }
      return createPortal(<div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/35 p-4" onClick={close}>
        <div role="dialog" aria-modal="true" aria-labelledby="gochat-call-confirm-title" className="flex min-h-[222px] w-full max-w-[625px] flex-col rounded-[22px] bg-[#f9f9f9] p-[30px] text-[#111b21] shadow-xl"
          onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') close() }}>
          <h2 id="gochat-call-confirm-title" className="text-2xl font-normal">Call {target ? chatName(target, me.id) : callHistoryPerson?.name}</h2>
          <div className="mt-auto flex items-center justify-end gap-5">
            <button type="button" autoFocus onClick={close} className="cursor-pointer rounded-full px-3 py-3 text-base font-medium text-[#008069] hover:bg-black/5">Cancel</button>
            <button type="button" onClick={() => void confirm()} className="flex cursor-pointer items-center gap-3 rounded-full bg-[#1daa61] px-6 py-3 text-base font-semibold text-white hover:bg-[#159653]">{callHistoryMedia === 'video' ? <TbVideo size={20}/> : <TbPhone size={20}/>} {callHistoryMedia === 'video' ? 'Video call' : 'Voice call'}</button>
          </div>
        </div>
      </div>, document.body)
    })()}
    {deleteConfirm && deleteSelection && createPortal(
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 p-4" onClick={() => { setDeleteConfirm(false); setDeleteSelection(null) }}>
        <div role="dialog" aria-modal="true" aria-labelledby="gochat-delete-selected-title"
          onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') { setDeleteConfirm(false); setDeleteSelection(null) } }}
          className="w-full max-w-[280px] rounded-[28px] bg-white px-4 pb-4 pt-6 text-[#0a0a0a] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)]">
          <h2 id="gochat-delete-selected-title" className="mb-6 text-center text-[22px] font-normal leading-7">Delete {deleteSelection.length === 1 ? 'message' : 'messages'}?</h2>
          <button type="button" disabled={deletingSelection} onClick={() => void deleteSelectedMessages()} className="h-10 w-full rounded-full border border-black/20 px-6 text-sm font-semibold text-[#b80531] hover:bg-black/5">{deleteSelection.every(id => displayMessages.some(message => message.id === id && isFailedSend(message))) ? 'Delete' : 'Delete for everyone'}</button>
          <button type="button" autoFocus onClick={() => { setDeleteConfirm(false); setDeleteSelection(null) }} className="mt-2 h-10 w-full rounded-full px-4 text-sm font-semibold text-[var(--crm-review)] hover:bg-black/5">Cancel</button>
        </div>
      </div>, document.body)}
    <aside className={`gochat-chat-list-panel gochat-scroll relative w-full shrink-0 border-r border-[#e5e8e0] md:w-[438px] ${goChatView === 'calls' ? selectedCallHistory ? 'hidden md:flex' : 'flex' : active && !newPanel ? 'hidden md:flex' : 'flex'} flex-col`}>
      {goChatView === 'calls' && !newPanel ? <GoChatCallsList navigation={inboxFilters} selected={selectedCallHistory?.id ?? null} onSelect={setSelectedCallHistory} onNewCall={() => { setCallPickerSearch(''); setCallPicker(true) }}/> : <>
      <ChatPanelTransition panel={newPanel === 'group' && groupStep === 'details' ? 'details' : newPanel ?? 'inbox'}>
      {newPanel ? <NewChatPanel
        mode={newPanel}
        groupStep={groupStep}
        onStepChange={setGroupStep}
        directory={displayDirectory}
        groupCandidates={groupCandidates}
        creatableClients={creatableClients}
        canCreateGroup={canCreateGroup}
        canCreateStaffGroup={canCreateStaffGroup}
        canCreateClientGroup={canCreateClientGroup}
        groupAudience={groupAudience}
        groupClient={groupClient}
        groupTitle={groupTitle}
        groupMembers={groupMembers}
        groupPhoto={groupPhoto}
        busy={busy}
        onClose={() => { setGroupStep('members'); setNewPanel(newPanel === 'group' ? 'chat' : null) }}
        onOpenGroup={() => {
          setGroupStep('members')
          setGroupAudience(canCreateStaffGroup ? 'staff' : 'client')
          if (me.role === 'client') setGroupClient(creatableClients[0]?.id ?? null)
          setNewPanel('group')
        }}
        onAudienceChange={audience => { setGroupAudience(audience); setGroupClient(null); setGroupMembers([]) }}
        onClientChange={id => { setGroupClient(id); setGroupMembers([]) }}
        onTitleChange={setGroupTitle}
        onMembersChange={setGroupMembers}
        onPhotoChange={setGroupPhoto}
        onStartChat={person => { void startDirect(person) }}
        onCreateGroup={() => { void createGroup() }}
      /> : inboxLoading ? <GoChatInboxSkeleton /> : <>
      <div className="gochat-top-section border-b border-[#e5e8e0] px-[14px] pb-[10px] pt-3">
        {fileEntries.some(entry => entry.volatile && !entry.failed) && <div role="status" className="mb-3 rounded-lg bg-[#f9f1df] px-3 py-2 text-sm text-[#684b16]">
          These files are only saved in this tab. Keep it open until sending finishes.
        </div>}
        {fileOutbox.isStorageUnavailable() && !fileEntries.some(entry => entry.volatile && !entry.failed) && <div role="status" className="mb-3 rounded-lg bg-[#f9f1df] px-3 py-2 text-sm text-[#684b16]">
          Browser storage is unavailable. Previously queued files may be inaccessible until storage is restored.
        </div>}
        {!online && <div role="status" className="mb-3 rounded-lg bg-[#f9f1df] px-3 py-2 text-sm text-[#684b16]">
          Connecting to GoChat… <button type="button" className="font-medium underline" onClick={() => {
            if (navigator.onLine) window.dispatchEvent(new Event('gochat-file-outbox-start'))
          }}>Retry now</button>
        </div>}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1"><Search aria-hidden="true" className="crm-toolbar-search-icon pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input type="search" aria-label="Search chats" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search or start a new chat" className="form-field search-input-with-icon crm-toolbar-search gochat-search-field h-9 w-full !text-[13px] !leading-[19.5px]"/></div>
          <button aria-label="New chat or group" title="New chat or group" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d6dad0] bg-[#fdfdfa] text-[#15201c] hover:bg-[#f2f4ee]" onClick={() => setNewPanel('chat')}><SquarePen size={16}/></button>
        </div>
        {inboxFilters}
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto px-2 py-1 motion-safe:animate-[spring-directory-enter_450ms_cubic-bezier(0.16,1,0.3,1)_both]">{visible.length ? visible.map(chat => {
  const pending = latestFiles.get(chat.id)
  const pendingIsLatest = !!pending && (!chat.lastMessage || pending.createdAt >= chat.lastMessage.createdAt)
  const last: Chat['lastMessage'] = pendingIsLatest && pending ? {
    body: pending.caption, kind: describeGoChatSelection(pending.file.name, pending.file.type, pending.mode)?.kind ?? 'document',
    senderId: me.id, createdAt: pending.createdAt,
  } : chat.lastMessage
  const outgoing = !!last && last.kind !== 'system' && last.senderId === me.id
  const reactionPreview = !pendingIsLatest ? chat.reactionPreview : null
  const currentMessage = selected === chat.id && last ? messages.find(message => message.createdAt === last.createdAt && message.senderId === last.senderId) : undefined
  const preview = previewDetails[chat.id]
  const deleted = !!last && (last.deletedAt != null || (last.deletedAt === undefined && last.body === 'This message was deleted'))
  const directFile = chat.kind === 'direct' && !!last && (last.kind === 'document' || last.kind === 'image' || last.kind === 'video')
    && !deleted
  const groupMessage = chat.kind === 'group' && !!last && last.kind !== 'system'
  const groupFile = groupMessage && !deleted && (last?.kind === 'document' || last?.kind === 'image' || last?.kind === 'video')
  const groupSender = groupMessage && !outgoing
    ? chat.members.find(member => member.id === last?.senderId)?.name
      || directory.find(person => person.id === last?.senderId)?.name || 'Someone'
    : null
  const attachmentName = pendingIsLatest ? pending?.file.name : preview?.createdAt === last?.createdAt ? preview?.attachmentName : undefined
  const receipt = (currentMessage ? receipts[currentMessage.id] : undefined)
    ?? (preview?.createdAt === last?.createdAt ? preview?.receipt : undefined)
  const read = !!receipt && receipt.recipients > 0 && receipt.read_count === receipt.recipients
  const delivered = !!receipt && receipt.delivered > 0
  const savedDraft = selected !== chat.id && !drafts.current[chat.id]?.editId && drafts.current[chat.id]?.text.trim()
    ? drafts.current[chat.id].text : null
  return <button key={chat.id} aria-current={selected === chat.id ? 'true' : undefined} onClick={() => { openConversation(chat.id); setInfo(false) }}
    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left ${selected === chat.id ? 'bg-[var(--crm-app-bg)]' : 'hover:bg-[#f8f9f6]'}`}>
    <ChatAvatar list group={chat.kind === 'group'} person={chatAvatarPerson(chat, me.id, signedUrls)}/>
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-2">
        <span className="gochat-list-name truncate">{chatName(chat, me.id)}</span>
        {last && <time dateTime={reactionPreview?.createdAt ?? last.createdAt} className={`gochat-list-time shrink-0 ${chat.unread > 0 ? 'gochat-list-time-unread' : ''}`}>{chatListTime(reactionPreview?.createdAt ?? last.createdAt)}</time>}
      </span>
      <span className="gochat-list-preview flex min-w-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1">
        {savedDraft ? <span className="gochat-list-draft"><span className="gochat-list-draft-label">Draft: </span><span className="gochat-list-draft-text">{savedDraft}</span></span>
          : Object.values(typingActors).some(actor => actor.conversationId === chat.id)
          ? <span className="inline-flex items-center gap-1 text-[#1d4b40]">Typing<span className="gochat-typing-dots" aria-hidden="true"><i/><i/><i/></span></span>
          : reactionPreview ? <span className="truncate">
            <GoChatEmojiText text={`${chat.kind === 'group' ? `${reactionPreview.actorId === me.id ? 'You' : reactionPreview.actorName} reacted` : 'Reacted'} ${reactionPreview.emoji} to: `}/>
            {reactionPreview.kind === 'image' ? <><ImageIcon size={15} className="inline-block align-text-bottom" aria-label="Photo"/> Photo</>
              : reactionPreview.kind === 'video' ? <>Video</>
              : reactionPreview.kind === 'document' ? <><FileText size={15} className="inline-block align-text-bottom" aria-label="Document"/> {reactionPreview.attachmentName || 'Document'}</>
              : `"${reactionPreview.body}"`}
          </span>
          : <>{outgoing && !deleted && (pendingIsLatest ? <Clock size={16} className="shrink-0" aria-label="Pending"/> : delivered ? <DoubleCheck read={read}/> : <Check size={16} className="shrink-0" aria-label="Sent"/>)}
            {last?.kind === 'system' && parseCallHistory(last.body) && <span className="flex shrink-0 items-center">{parseCallHistory(last.body)?.media === 'video' ? <TbVideo size={14}/> : <CallHistoryIcon outgoing={last.senderId === me.id} missed={['missed', 'declined'].includes(parseCallHistory(last.body)!.status)} size={14}/>}</span>}
            {last?.kind === 'system' && last.body === 'pinned a message' && <TbPinned size={15} className="shrink-0 text-[#66726c]" aria-label="Pinned message"/>}
            {chat.pinnedAt && <TbPinned size={15} className="shrink-0 text-[#66726c]" aria-label="Pinned chat"/>}
            {groupMessage && <span className="shrink-0 whitespace-nowrap">{outgoing ? 'You' : groupSender}:</span>}
            {directFile && (last?.kind === 'image' ? <ImageIcon size={16} className="shrink-0" aria-label="Image"/> : <FileText size={16} className="shrink-0" aria-label="Document"/>)}
            {groupFile && (last?.kind === 'image' ? <ImageIcon size={16} className="shrink-0" aria-label="Image"/> : <FileText size={16} className="shrink-0" aria-label="Document"/>)}
            {outgoing && !groupMessage && <span className="shrink-0">You:</span>}
            {deleted && <Ban size={15} className="shrink-0" aria-hidden="true"/>}
            <span className={deleted ? "truncate italic" : "truncate"}>{groupFile ? (last?.kind === 'image' ? 'Photo' : attachmentName || 'Document') : directFile ? attachmentName || (last?.kind === 'image' ? 'Photo' : 'Document') : deleted ? (outgoing ? 'You deleted this message' : 'This message was deleted') : chatPreview(chat, me.id)}</span></>}
        </span>
        <span className="gochat-list-indicators">
          {!!mentionCounts[chat.id] && <span className="gochat-list-mention" aria-label={`${mentionCounts[chat.id]} unread mentions`}><AtSign size={20}/></span>}
          {chat.unread > 0 && <span className="gochat-unread-count" aria-label={`${chat.unread} unread messages`}>{chat.unread}</span>}
        </span>
      </span>
    </span>
  </button>
}) : null}
      {!!searchContacts.length && <div className="space-y-1">
        <p className="px-3 py-2 text-sm text-[#66726c]">Contacts</p>
        {searchContacts.map(person => <button key={person.id} onClick={() => void startDirect(person)}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-[#f8f9f6]">
          <ChatAvatar list person={person}/><span className="truncate">{person.name}</span>
        </button>)}
      </div>}
      {!visible.length && !searchContacts.length && <p className="p-8 text-center text-sm text-[#66726c]">No conversations here. Start a chat with the button above.</p>}
      </div>
      </>}
      </ChatPanelTransition>
      </>}
      {clearNotice && <div className="gochat-chat-deleted-notice gochat-clear-notice" role="status">Clearing chat<button type="button" onClick={undoPersonalClear}>Undo</button></div>}
      {deleteNotice !== null && <div className="gochat-chat-deleted-notice" role="status" aria-live="polite">Chat deleted</div>}
    </aside>
    {goChatView === 'calls' && !newPanel ? <GoChatCallDetails entry={selectedCallHistory} onBack={() => setSelectedCallHistory(null)}
      canCall={!!selectedCallHistory && chats.some(chat => chat.id === selectedCallHistory.conversationId)}
      onMessage={() => { if (selectedCallHistory) openConversation(selectedCallHistory.conversationId) }}
      onGroupInfo={() => { if (selectedCallHistory) { openConversation(selectedCallHistory.conversationId); setInfo(true) } }}
      onCall={media => { if (selectedCallHistory) { setCallHistoryMedia(media); setCallHistoryConfirmId(selectedCallHistory.conversationId) } }}
      onPersonAction={(id, media) => {
        const person = selectedCallHistory?.participants?.find(p => p.id === id)
        if (!person || id === me.id) return
        if (media === 'message') {
          void supabase.rpc('chat_start_direct', { p_other: id }).then(async result => {
            if (result.error) { showErrorToast(result.error.message); return }
            await loadInbox(); openConversation(result.data as string)
          })
        } else { setCallHistoryMedia(media); setCallHistoryPerson(person) }
      }}/> :
    <section style={active && chatPrefs.themes[active.id] ? { backgroundColor: chatPrefs.themes[active.id] } : undefined} className={`gochat-scroll gochat-conversation-surface relative min-w-0 flex-1 ${active && !newPanel ? 'flex' : 'hidden md:flex'} flex-col`}>
      {active ? <><GoChatConversationHeader
        person={chatAvatarPerson(active, me.id, signedUrls)}
        group={active.kind === 'group'}
        title={chatName(active, me.id)}
        subtitle={typingNames.length ? <span className="inline-flex items-center gap-1">{typingNames.join(", ")} typing<span className="gochat-typing-dots" aria-label="Typing"><i/><i/><i/></span></span> : active.kind === 'group' ? groupMemberNames(active, me.id) : 'Contact info'}
        videoAction={<><button type="button" disabled={!!selection} aria-label="Video call" title="Video call" onClick={() => audioCalls?.current?.start(active, 'video')} className="gochat-header-action flex items-center justify-center text-[#34443e] focus-visible:outline-2"><TbVideo aria-hidden="true" size={24} strokeWidth={1.5}/></button><button type="button" disabled={!!selection} aria-label="Voice call" title="Voice call" onClick={() => audioCalls?.current?.start(active)} className="gochat-header-action flex items-center justify-center text-[#34443e] focus-visible:outline-2"><TbPhone aria-hidden="true" size={24} strokeWidth={1.5}/></button></>}
        disabled={!!selection || forwardSelection !== null}
        menuOpen={menu} pinned={!!active.pinnedAt} muted={!!active.mutedUntil} canAddMember={!!active.members.find(member => member.id === me.id)?.admin}
        canClearChat={active.kind !== 'group' || !!active.members.find(member => member.id === me.id)?.admin}
        onBack={() => openConversation(null)} onInfo={() => { setMessageInfoId(null); setInfo(true) }}
        onMenu={() => setMenu(value => !value)} onPreference={action => void handleChatMenu(action)}
      />
        {!selection && <GoChatPinBanner pins={pins} viewerId={me.id} fileUrls={signedUrls} onJump={messageId => void jumpToPinned(messageId)} onUnpin={canPinMessages ? messageId => void setMessagePin(messageId, 'unpin') : undefined}/>}
        <div className="gochat-scroll-frame">
        <div ref={messageScroll} data-gochat-message-scroll onScroll={event => {
          const el = event.currentTarget
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          updateScrollControls()
        }} className="gochat-message-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-auto touch-auto">
          {olderAvailable && <button type="button" disabled={loadingOlder} onClick={() => void loadOlder()} className="mx-auto block rounded-full bg-[#fdfdfa] px-3 py-1 text-xs text-[#1d4b40]">{loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>}
          {displayMessages.length ? <div className="gochat-message-list mt-auto">{messageDays.map(day => <div key={day.date} className="gochat-message-day">
            <div className="pointer-events-none sticky top-2 z-[50] mt-2 mb-4 flex justify-center"><span className="rounded-[0.625rem] bg-white px-3 py-1 text-[11px] font-medium text-[#66726c] shadow-sm ring-1 ring-stone-200/70">{chatDayLabel(displayMessages[day.indices[0]].createdAt)}</span></div>
            {day.indices.map(index => { const m = displayMessages[index]; return <Fragment key={m.id}>
              {unreadDivider?.id === m.id && <div data-gochat-unread-divider className="gochat-unread-divider" role="separator" aria-label={`${unreadDivider.count} unread messages`}><span>{unreadDivider.count} unread {unreadDivider.count === 1 ? 'message' : 'messages'}</span></div>}
              <div key={m.id} data-gochat-message-id={m.id}
  onClickCapture={event => {
    if (forwardSelection !== null) {
      if ((event.target as HTMLElement).closest('[data-forward-select]')) return
      event.preventDefault(); event.stopPropagation()
      if (canForwardMessage(m)) setForwardSelection(current => current === null ? null : current.includes(m.id) ? current.filter(id => id !== m.id) : [...current, m.id])
      return
    }
    if (!deleteSelection || (event.target as HTMLElement).closest('[data-delete-checkbox]')) return
    event.preventDefault(); event.stopPropagation()
    if (canSelectForDelete(m)) toggleDeleteSelection(m.id)
  }} data-forward-selection={forwardSelection !== null ? 'true' : undefined}
  data-delete-selection={deleteSelection !== null ? 'true' : undefined}
  data-delete-selected={deleteSelection?.includes(m.id) ? 'true' : undefined}
  data-forward-selected={forwardSelection?.includes(m.id) ? 'true' : undefined}
  data-forward-group-incoming={forwardSelection !== null && active.kind === 'group' && m.senderId !== me.id ? 'true' : undefined}
  data-forward-personal-incoming={forwardSelection !== null && active.kind !== 'group' && m.senderId !== me.id && m.kind !== 'system' ? 'true' : undefined}
  data-gochat-message-run-end={m.kind === 'system' || (index < displayMessages.length - 1 && (displayMessages[index + 1].kind === 'system' || displayMessages[index + 1].senderId !== m.senderId || new Date(displayMessages[index + 1].createdAt).toDateString() !== new Date(m.createdAt).toDateString())) ? 'true' : undefined} className={`${highlighted === m.id ? 'gochat-message-jump-highlight' : ''} group flex ${m.kind === 'system' && !parseCallHistory(m.body) ? 'justify-center' : m.senderId === me.id ? 'justify-end' : 'justify-start'}`}>
  {forwardSelection !== null && canForwardMessage(m) && <label data-forward-select className="absolute top-1/2 z-[2] flex h-6 w-6 -translate-y-1/2 items-center justify-center">
    <input type="checkbox" aria-label="Select message to forward" checked={forwardSelection.includes(m.id)}
      onChange={() => setForwardSelection(current => current === null ? null : current.includes(m.id) ? current.filter(id => id !== m.id) : [...current, m.id])}
      className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"/>
    <span aria-hidden="true" className="pointer-events-none flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border-[1.6px] border-[#959393] text-white peer-checked:border-[var(--crm-review)] peer-checked:bg-[var(--crm-review)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--crm-review)]">
      {forwardSelection.includes(m.id) && <Check size={14} strokeWidth={2.5}/>}
    </span>
  </label>}
  {deleteSelection && canSelectForDelete(m) &&
    <label data-delete-checkbox className="absolute top-1/2 z-[2] flex h-6 w-6 -translate-y-1/2 items-center justify-center">
      <input type="checkbox" aria-label="Select your message" checked={deleteSelection.includes(m.id)}
        onChange={() => toggleDeleteSelection(m.id)} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"/>
      <span aria-hidden="true" className="pointer-events-none flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border-[1.6px] border-[#959393] text-white peer-checked:border-[var(--crm-review)] peer-checked:bg-[var(--crm-review)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--crm-review)]">
        {deleteSelection.includes(m.id) && <Check size={14} strokeWidth={2.5}/>}
      </span>
    </label>}
  {m.kind === 'system' ? parseCallHistory(m.body) ? <CallHistoryCard body={m.body} outgoing={m.senderId === me.id} createdAt={m.createdAt} onCall={() => { setCallHistoryMedia(parseCallHistory(m.body)?.media ?? 'voice'); setCallHistoryConfirmId(active.id) }}/> : <div className={m.body === 'pinned a message' || m.body === 'unpinned a message' || m.body === 'left the group' || m.body.startsWith('removed ') || m.body.startsWith('added ') || m.body.startsWith('sent message history to ') ? 'gochat-pin-notice' : 'max-w-[85%] rounded-[0.625rem] bg-white/90 px-3 py-1 text-center text-[11px] text-[#66726c] shadow-sm ring-1 ring-stone-200/60'}>{groupNoticeText(m.body, m.senderId, m.senderName, active, me.id)}{pendingMemberHistory[m.id] !== undefined && <>{' '}<button type="button" className="gochat-notice-history-link" onClick={() => setHistoryNotice(m.id)}>Send message history</button></>}</div> : <GoChatMessageBubble message={m} mine={m.senderId === me.id} group={active.kind === 'group'}
  sender={active.members.find(member => member.id === m.senderId)}
  viewerId={me.id} reactionNames={Object.fromEntries(active.members.map(member => [member.id, member.name]))}
  reactionAvatars={Object.fromEntries(active.members.map(member => [member.id, member.avatar]))}
  recentReactions={recentReactions}
  showSender={index === 0 || displayMessages[index - 1].kind === 'system' || displayMessages[index - 1].senderId !== m.senderId || new Date(displayMessages[index - 1].createdAt).toDateString() !== new Date(m.createdAt).toDateString()}
  replyText={privateReplies[m.id]?.text ?? replySourceFor(m)?.body}
  replyLabel={privateReplies[m.id]?.label ?? (replySourceFor(m)?.senderId === me.id ? 'You' : replySourceFor(m)?.senderName ?? undefined)}
  replySource={replySourceFor(m)}
  replyPdfUrl={replySourceFor(m)?.attachmentPath ? signedUrls[replySourceFor(m)!.attachmentPath!] : undefined}
  replyThumbnail={replySourceFor(m)?.kind === 'image' && replySourceFor(m)?.attachmentPath ? signedUrls[replySourceFor(m)!.attachmentPath!] : undefined}
  onJumpReply={replySourceFor(m) && !privateReplies[m.id] ? () => jumpToReply(m) : undefined}
  fileUrl={m.attachmentPath ? signedUrls[m.attachmentPath] : undefined} onRequestPdfUrl={signFiles} receipt={receipts[m.id]}
  menuOpen={messageMenu === m.id} onMenuChange={id => {
    setMessageMenu(id)
    if (id && m.senderId === me.id && !m.deletedAt && !m.delivery) loadMessageDetails(id, active.id)
  }}
  onMessageInfo={() => { loadMessageDetails(m.id, active.id); setInfo(false); setMessageInfoId(m.id) }}
  onPrefetchInfo={m.senderId === me.id && !m.deletedAt && !m.delivery ? () => loadMessageDetails(m.id, active.id) : undefined}
  onReply={() => { setReply(m); composerInput.current?.focus() }}
  onForward={() => { setFileForwardError(null); setForwardBatch([]); setForwardId(m.id) }}
  onMenuForward={() => { setDeleteSelection(null); setForwardSelection([m.id]); setAttachOpen(false); setEmojiOpen(false) }}
  onReplyPrivately={active.kind === 'group' && m.senderId !== me.id && !m.deletedAt && active.members.some(member => member.id === m.senderId)
    ? () => { const person = active.members.find(member => member.id === m.senderId); if (person) void startDirect(person, { ...m, privateGroup: active.title }) }
    : undefined}
  onEdit={() => { setDismissedPreview(m.linkPreviewDisabled ? firstGoChatLink(m.body) ?? null : null); setEditId(m.id); setDraft(m.body); setDraftMentions(m.mentions ?? []); setMention(null) }}
  pinned={pins.some(pin => pin.message.id === m.id)} onPin={canPinMessages ? () => {
    if (pins.some(pin => pin.message.id === m.id)) void setMessagePin(m.id, 'unpin')
    else setPinDialog(m.id)
  } : undefined}
  onSelectDelete={canSelectForDelete(m)
    ? () => { setDeleteSelection([m.id]); setDeleteConfirm(false); setEmojiOpen(false); setAttachOpen(false) } : undefined}
  onDelete={() => void messageAction(m.id, 'delete')}
  onDeleteForMe={active.kind === 'direct' && !m.delivery ? async () => {
    const result = await supabase.rpc('chat_delete_direct_for_me', { p_message_id: m.id })
    if (result.error) { setError(result.error.message); return false }
    if (selectedRef.current === active.id) setMessages(current => current.filter(message => message.id !== m.id))
    void loadInbox(active.id)
    void refreshPins(active.id)
    return true
  } : undefined}
  onHideDeleted={() => hideDeletedMessage(m.id)}
  onMessageSender={active.kind === 'group' && m.senderId !== me.id && active.members.some(member => member.id === m.senderId) ? (() => { const person = active.members.find(member => member.id === m.senderId); if (person) void startDirect(person) }) : undefined}
  onReact={emoji => void messageAction(m.id, 'react', emoji)}
  onRetry={() => { const entry = fileEntries.find(item => item.id === m.id); if (entry) void fileOutbox.retry(entry).catch(() => setError('Could not retry this file.')); else void retryMessage(m) }}
  onVote={id => void vote(id)}/>}</div></Fragment>})}</div>)}</div> : loadedConversation === active.id && active.kind === 'direct'
          ? <EmptyDirectConversation/>
          : loadedConversation === active.id ? <div className="mt-auto pb-3 text-center text-sm text-[#66726c]">No messages yet.</div> : null}</div>
          {!selection && forwardSelection === null && <div className="gochat-scroll-actions">
            {mentionTargets.length > 0 && loadedConversation === active.id && <button type="button" className="gochat-scroll-action" aria-label="Scroll to mentions" onClick={async () => {
              const target = mentionTargets[0]
              if (!target) return
              const jumped = await jumpToMessage(target.message_id, { id: target.message_id, createdAt: target.created_at })
              if (jumped) setMentionTargets(current => current.filter(item => item.message_id !== target.message_id))
            }}><AtSign size={24} aria-hidden="true"/><span className="gochat-scroll-badge">{mentionTargets.length}</span></button>}
            {scrollControls.far && <button type="button" className="gochat-scroll-action" aria-label="Scroll to bottom" onClick={() => {
              const el = messageScroll.current
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
            }}><ChevronDown size={24} aria-hidden="true"/>{scrollControls.count > 0 && <span className="gochat-scroll-badge">{scrollControls.count}</span>}</button>}
          </div>}
        </div>
        {forwardSelection !== null && <div className={selectionBarClass} style={selectionBarFont}>
          <button type="button" aria-label="Cancel forward" onClick={() => setForwardSelection(null)} className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-black/5"><X size={20}/></button>
          <span className="mr-[10px] flex-1 text-[14.5px] leading-[14.5px]">{forwardSelection.length} selected</span>
          <button type="button" aria-label="Forward messages" disabled={!forwardSelection.length} className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-black/5 disabled:opacity-40" onClick={() => {
            const ids = displayMessages.filter(message => forwardSelection.includes(message.id) && canForwardMessage(message)).map(message => message.id)
            if (!ids.length) return
            setForwardBatch(ids); setForwardId(ids[0]); setForwardSelection(null); setFileForwardError(null)
          }}><GoChatForwardIcon size={24}/></button>
        </div>}
        {deleteSelection && <div className={selectionBarClass} style={selectionBarFont}>
          <button type="button" aria-label="Cancel selection" onClick={() => setDeleteSelection(null)} className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-black/5"><X size={20}/></button>
          <span className="mr-[10px] flex-1 text-[14.5px] leading-[14.5px]">{deleteSelection.length} selected</span>
          <button type="button" aria-label="Delete selected messages" disabled={!deleteSelection.length || deletingSelection}
            onClick={() => setDeleteConfirm(true)} className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-black/5 disabled:opacity-40"><Trash2 size={20}/></button>
        </div>}
        {!deleteSelection && forwardSelection === null && active.kind === 'group' && postingAllowed === false && !active.members.find(member => member.id === me.id)?.admin ?
          <div className="gochat-admin-only">Only <strong>admins</strong> can send messages</div> :
          !deleteSelection && forwardSelection === null && <div className="gochat-composer" style={{
          position: 'relative', margin: '0 12px 12px', borderRadius: reply ? '14px 14px 26px 26px' : 26,
          backgroundColor: '#fff', boxShadow: '0 1px 6px rgb(0 0 0 / 12%)',
        }}>
        {draftPreview && draftLink && dismissedPreview !== draftLink && <GoChatLinkPreview url={draftLink} preview={draftPreview} onDismiss={() => setDismissedPreview(draftLink)}/>}
        {reply && <div className={`${goChatReferenceFont.className} rounded-t-[8px] px-2 pt-2`}>
          <div className="flex items-center overflow-hidden rounded-[7.5px] bg-[rgba(194,189,184,0.15)]">
            <div className="min-w-0 flex-1">
              <GoChatQuotedMessage source={reply} text={reply.body} nameClass={replyNameColor}
                pdfUrl={reply.attachmentPath ? signedUrls[reply.attachmentPath] : undefined} onRequestPdfUrl={signFiles}
                label={reply.privateGroup ? `${reply.senderName || 'Unknown sender'} · ${reply.privateGroup}` : reply.senderId === me.id ? 'You' : reply.senderName || 'Unknown sender'}
                thumbnail={reply.kind === 'image' && reply.attachmentPath ? signedUrls[reply.attachmentPath] : undefined}/>
            </div>
            <div className="flex w-16 shrink-0 justify-center">
              <button type="button" aria-label="Cancel reply" onClick={() => setReply(null)} className="flex h-10 w-10 items-center justify-center rounded-full text-[#0a0a0a] hover:bg-black/5"><X size={24}/></button>
            </div>
          </div>
        </div>}
        <div className="gochat-composer-row" style={{
          position: 'relative', display: 'flex', alignItems: 'center', padding: 5, minHeight: 52,
        }}>
          <div ref={attachmentMenuRef} className="gochat-composer-tool relative shrink-0"><button ref={attachmentButtonRef} type="button" onClick={() => setAttachOpen(open => !open)} aria-label="Attach" aria-describedby={attachOpen ? undefined : "gochat-attach-tooltip"} aria-expanded={attachOpen} style={{ cursor: 'pointer' }} className="flex h-10 w-10 items-center justify-center"><LuPaperclip aria-hidden="true" size={22} strokeWidth={2.18} className="-rotate-45"/></button>
            {!attachOpen && <span id="gochat-attach-tooltip" role="tooltip" className="gochat-composer-tooltip">Attach</span>}
            {attachOpen && <div className="gochat-attachment-menu">
              <button type="button" className="gochat-attachment-item" onClick={() => void pickGoChatFiles('document', documentInputRef.current, files => selectFiles(files, 'document'))}><AttachmentMenuIcon name="document"/>Document</button>
              <label className="gochat-attachment-item"><AttachmentMenuIcon name="photos"/>Photos & videos<input className="sr-only" type="file" multiple accept={GOCHAT_MEDIA_ACCEPT} onChange={e => { selectFiles(Array.from(e.target.files ?? []), 'media'); e.target.value=''; setAttachOpen(false) }}/></label>
              <button className="gochat-attachment-item" onClick={() => void openCamera()}><AttachmentMenuIcon name="camera"/>Camera</button>
              {active.kind === 'group' && <button type="button" className="gochat-attachment-item" onClick={() => {setPollOpen(true);setAttachOpen(false)}}><AttachmentMenuIcon name="poll"/>Poll</button>}
            </div>}
            <input ref={documentInputRef} type="file" hidden multiple accept={GOCHAT_DOCUMENT_ACCEPT} onChange={e => { selectFiles(Array.from(e.target.files ?? []), 'document'); e.target.value = '' }}/>
          </div>
          <div className="gochat-composer-tool gochat-composer-emoji-tool relative shrink-0"><button ref={emojiTrigger} data-gochat-emoji-trigger type="button" onMouseDown={() => { if (composerInput.current) composerRange.current = composerSelection(composerInput.current) }} onClick={() => setEmojiOpen(!emojiOpen)} aria-label="Emojis" aria-describedby={emojiOpen ? undefined : "gochat-emoji-tooltip"} aria-expanded={emojiOpen} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, flexShrink: 0,
          }}><Smile size={22} strokeWidth={2.18} aria-hidden="true"/></button>
            {!emojiOpen && <span id="gochat-emoji-tooltip" role="tooltip" className="gochat-composer-tooltip">Emojis</span>}
          </div>
          {emojiOpen && <GoChatEditorEmojiPicker anchor={emojiTrigger.current} placement="top" onClose={() => setEmojiOpen(false)} onSelect={emoji => {
            const field = composerInput.current
            if (field) {
              const range = composerRange.current ?? composerSelection(field)
              changeDraft(insertComposerText(field, emoji, range))
              composerRange.current = [range[0] + emoji.length, range[0] + emoji.length]
              setMentionOpen(false)
            }
            setEmojiOpen(false)
          }}/>}
          <GoChatComposerInput fieldRef={composerInput} value={draft} onSelectionChange={range => {
            composerRange.current = range
            if (composerInput.current) updateMention(composerInput.current.textContent ?? '', range)
          }} onPaste={e => {
            const images = goChatClipboardImages(e.clipboardData)
            if (images.some(file => validateFileSelection(file, 'media'))) {
              e.preventDefault()
              const [start, end] = composerSelection(e.currentTarget)
              const pastedText = e.clipboardData.getData('text/plain')
              const caption = pastedText
                ? draft.slice(0, start) + pastedText + draft.slice(end)
                : draft
              selectFiles(images, 'media', { text: draft, caption })
            }
          }} onChange={value => {
            changeDraft(value)
            const field = composerInput.current
            if (field) updateMention(value, composerSelection(field))
          }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return
              if (mention && e.key === 'Escape') { e.preventDefault(); setMention(null); return }
              if (mention && mentionCount && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault()
                setMentionIndex(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + mentionCount) % mentionCount)
                return
              }
              if (mention && mentionCount && e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                const person = mentionMembers[mentionIndex - Number(showMentionAll)]
                if (showMentionAll && mentionIndex === 0) selectMention('all', null)
                else if (person) selectMention(person.name, person.id)
                return
              }
              if (e.key === 'Enter' && !e.shiftKey) {e.preventDefault(); void send()}
            }}
            />
          {mention && mentionCount > 0 && <GoChatMentionPicker members={mentionMembers} showAll={showMentionAll}
            index={Math.min(mentionIndex, mentionCount - 1)} onHighlight={setMentionIndex} onPick={selectMention}/>}
          <button disabled={busy || !draft.trim()} onClick={() => void send()} aria-label="Send" style={{ flex: '0 0 auto' }} className="gochat-composer-send flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1d4b40] text-white disabled:opacity-40"><Send size={24}/></button>
        </div>
        </div>}
       </> : <div className="m-auto text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#e9ece7] text-[#66726c]"><MessageSquare aria-hidden="true" size={32} strokeWidth={1.8}/></div><h2 className="font-semibold">Select a conversation</h2><p className="mt-1 text-sm text-[#66726c]">Choose a chat or start a new one.</p></div>}
      {selection && active?.id === selection.conversationId && <GoChatFileComposer
        initialFiles={selection.files} initialCaption={selection.initialCaption} mode={selection.mode} onClose={() => {
          const navigation = pendingFileNavigation.current
          pendingFileNavigation.current = null
          setSelection(null)
          if (navigation) openConversation(navigation.id, true)
        }} onDiscardCancel={() => { pendingFileNavigation.current = null }}
        onSend={queueFiles}/>}
    </section>}
    {messageInfoId && active && !selection && !newPanel && (() => {
      const message = messages.find(item => item.id === messageInfoId && item.senderId === me.id && !item.deletedAt && !item.delivery)
      return message ? <GoChatMessageInfo key={message.id} message={message} members={active.members.filter(member => member.id !== me.id)}
        fileUrl={message.attachmentPath ? signedUrls[message.attachmentPath] : undefined}
        onRequestPdfUrl={signFiles} pinned={pins.some(pin => pin.message.id === message.id)}
        rows={messageDetails[message.id]?.rows} error={messageDetails[message.id]?.error ?? false}
        receipt={receipts[message.id]} suspended={!!forwardId} onClose={closeMessageInfo}
        onForward={() => { setFileForwardError(null); setForwardId(message.id) }}/> : null
    })()}
    {info && active && !selection && !pinPermissionsOpen && !manageContact && !manageMembers && <aside aria-label={active.kind === 'group' ? 'Group info' : 'Contact info'} className={`${goChatReferenceFont.className} gochat-info-panel gochat-info-sidebar ${active.kind === 'group' ? 'gochat-group-info' : 'gochat-direct-info'} absolute inset-y-0 right-0 z-10 w-full overflow-y-auto md:relative min-[768px]:w-[303px] min-[768px]:flex-[0_0_303px]`}>
      <header className="mb-6 flex items-center gap-3">
        <button type="button" onClick={() => setInfo(false)} aria-label="Close info" className="gochat-info-close"><X size={19}/></button>
        <h2 className="font-semibold">{active.kind === 'group' ? 'Group info' : 'Contact info'}</h2>
      </header>
      <div className="gochat-info-profile">
        <div className="gochat-info-avatar">
          <GoChatProfilePhoto src={chatAvatarPerson(active, me.id, signedUrls).avatar} name={chatName(active, me.id)}>
            <ChatAvatar group={active.kind === 'group'} person={chatAvatarPerson(active, me.id, signedUrls)} large/>
          </GoChatProfilePhoto>
          {active.kind === 'group' && canEditGroup && <div className="gochat-info-camera-wrap">
            <button type="button" className="gochat-info-camera" title="Change group image" aria-label="Change group image"
              onClick={event => {
                const input = event.currentTarget.nextElementSibling
                if (input instanceof HTMLInputElement) input.click()
              }}>
              <Camera size={24}/>
            </button>
            <input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={event => { if (event.target.files?.[0]) void uploadGroupImage(event.target.files[0]); event.target.value = '' }}/>
          </div>}
        </div>
        <div className="gochat-info-title">
          <h3>{chatName(active, me.id)}</h3>
          {active.kind === 'group' && canEditGroup && <button type="button" aria-label="Edit group name" title="Edit group name"
            onClick={() => setGroupNameEditor({ id: active.id, name: active.title })}><SquarePen size={18}/></button>}
        </div>
        {active.kind === 'direct' && activeContactPhone &&
          <p className="gochat-info-phone">{parsePhoneNumberFromString(activeContactPhone)?.formatInternational() ?? activeContactPhone}</p>}
        {active.kind === 'group' && <p className="gochat-info-subtitle">Group · <span>{active.members.length} members</span></p>}
        {active.kind === 'direct' && <button type="button" className="gochat-member-contact-message"
          onClick={() => { setInfo(false); setContactSearch(true); setMenuDialog('search') }}>
          <span><Search size={22}/></span>Search
        </button>}
      </div>
      {active.kind === 'direct' && <>
        <GoChatSharedContent conversationId={active.id} viewerId={me.id} refreshKey={active.updatedAt} onForward={forwardShared}/>
        <GoChatNotificationPreview/>
        <section className="gochat-contact-preferences" aria-label="Chat appearance">
          <button type="button" onClick={() => void handleChatMenu('theme')}><Palette size={22}/>Chat theme</button>
        </section>
      </>}
      {active.kind === 'direct' && (() => {
        const contact = active.members.find(member => member.id !== me.id)
        const groups = contact ? chats.filter(chat => chat.kind === 'group' &&
          chat.members.some(member => member.id === contact.id)) : []
        return groups.length > 0 && <section className="gochat-member-contact-groups">
          <h3>{groups.length} group{groups.length === 1 ? '' : 's'} in common</h3>
          {groups.map(group => <button type="button" key={group.id} onClick={() => { setInfo(false); openConversation(group.id) }}>
            <ChatAvatar person={chatAvatarPerson(group, me.id, signedUrls)} group/>{group.title}
          </button>)}
        </section>
      })()}
      {active.kind === 'direct' && <section className="gochat-contact-actions" aria-label="Chat settings">
        <button type="button" onClick={() => void handleChatMenu('export')}><Download size={22}/>Export chat</button>
        <button type="button" className="gochat-contact-clear" onClick={() => void handleChatMenu('clear')}><CircleMinus size={22}/>Clear chat</button>
        <button type="button" className="gochat-contact-clear" onClick={() => void handleChatMenu('delete-chat')}><Trash2 size={22}/>Delete chat</button>
      </section>}
      {active.kind === 'group' && <div className="gochat-info-members-section">
        <div className="gochat-info-section-heading">
          <h4>{active.members.length} members</h4>

        </div>
        {active.members.find(member => member.id === me.id)?.admin && <button type="button" onClick={() => setAddingMember(!addingMember)} className="gochat-info-permissions gochat-info-add">
          <span className="gochat-info-row-icon">
            <TbUserPlus aria-hidden="true" size={24}/>
          </span><span>Add member</span>
        </button>}
        {active.members.map(person => <button type="button" key={person.id} className="gochat-info-member"
          onClick={() => void openGroupMemberContact(person.id)}>
            <ChatAvatar person={person}/>
          <span className="gochat-info-member-name" title={person.name}>{person.name}{person.id === me.id ? ' (You)' : ''}
          </span>
            {person.admin && <span className="gochat-info-admin">Group admin</span>}
        </button>)}
        {active.members.find(member => member.id === me.id)?.admin && <button type="button" className="gochat-info-permissions gochat-info-manage" onClick={() => setManageMembers('members')}>
          Manage members
        </button>}
        <button type="button" className="gochat-info-permissions" onClick={() => setManageMembers('changes')}>
          <span className="gochat-info-row-icon"><List size={24}/></span><span className="flex-1 text-left">View member changes</span><ChevronRight size={18} aria-hidden="true"/>
        </button>
      </div>}
      {active.kind === 'group' && <>
        <GoChatSharedContent conversationId={active.id} viewerId={me.id} refreshKey={active.updatedAt} group onForward={forwardShared}/>
        <div className="gochat-info-group-settings">
        <h4>Settings</h4>
        {active.members.find(member => member.id === me.id)?.admin && <button type="button" onClick={() => setPinPermissionsOpen(true)} className="gochat-info-permissions">
          <span className="gochat-info-row-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M10.13 22a1 1 0 0 1-.98-.88l-.3-2.32a3.79 3.79 0 0 1-.61-.3c-.2-.12-.38-.24-.57-.38l-2.17.9a.98.98 0 0 1-1.25-.4L2.4 15.4a.94.94 0 0 1-.13-.7.96.96 0 0 1 .38-.6l1.87-1.42a2.39 2.39 0 0 1-.02-.34v-.68c0-.1 0-.22.02-.34L2.65 9.9a.96.96 0 0 1-.38-.6.94.94 0 0 1 .13-.7l1.85-3.22a.98.98 0 0 1 1.25-.4l2.17.9a6.82 6.82 0 0 1 1.18-.68l.3-2.33a1 1 0 0 1 .97-.87h3.76a1 1 0 0 1 .97.88l.3 2.32a5.5 5.5 0 0 1 1.17.68l2.18-.9a.98.98 0 0 1 1.25.4L21.6 8.6c.13.22.17.45.13.7a.96.96 0 0 1-.38.6l-1.88 1.42.03.34v.68c0 .1-.02.22-.05.34l1.88 1.42c.2.15.32.35.37.6.05.25 0 .48-.13.7l-1.84 3.2a1.04 1.04 0 0 1-1.28.42l-2.13-.9a6.84 6.84 0 0 1-1.17.68l-.3 2.32a1 1 0 0 1-.97.88h-3.76Zm.87-2h1.97l.35-2.65a5.6 5.6 0 0 0 2.65-1.53l2.48 1.03.98-1.7-2.16-1.63c.09-.23.15-.47.18-.73a6.15 6.15 0 0 0 0-1.58c-.03-.26-.1-.5-.18-.74l2.16-1.62-.98-1.7-2.47 1.05a5.56 5.56 0 0 0-2.66-1.55L13 4h-1.97l-.35 2.65a5.6 5.6 0 0 0-2.66 1.53L5.55 7.15l-.98 1.7 2.15 1.6a6.06 6.06 0 0 0 0 3.08l-2.15 1.62.98 1.7 2.47-1.05a5.55 5.55 0 0 0 2.66 1.55L11 20Zm1.05-4.5c.97 0 1.8-.34 2.47-1.03A3.37 3.37 0 0 0 15.55 12c0-.97-.34-1.8-1.03-2.47a3.37 3.37 0 0 0-2.47-1.03c-.98 0-1.81.34-2.49 1.03A3.4 3.4 0 0 0 8.55 12c0 .97.34 1.8 1.01 2.47.68.69 1.5 1.03 2.49 1.03Z"/></svg></span><span className="flex-1 text-left">Group permissions</span><ChevronRight size={18} aria-hidden="true"/>
        </button>}
        <GoChatNotificationPreview settingsRow/>
        </div>
        <div className="gochat-info-group-actions">
          <button type="button" className="gochat-info-permissions" onClick={() => void handleChatMenu('export')}>
            <span className="gochat-info-row-icon"><Download size={24}/></span><span className="flex-1 text-left">Export chat</span>
          </button>
          {active.members.find(member => member.id === me.id)?.admin && <button type="button" className="gochat-info-danger"
            onClick={() => void handleChatMenu('clear')}><span className="gochat-info-row-icon"><CircleMinus size={24}/></span>Clear chat</button>}
          <button type="button" onClick={() => void handleChatMenu('leave')} className="gochat-info-danger"><span className="gochat-info-row-icon"><LogOut size={24}/></span>Exit group</button>
        </div>
      </>}
    </aside>}
    {manageContact && active?.kind === 'group' && <GoChatMemberContactInfo member={manageContact} isSelf={manageContact.id === me.id}
      viewerId={me.id} directConversationId={manageContact.id === me.id ? null :
        chats.find(chat => chat.kind === 'direct' && chat.members.some(m => m.id === manageContact.id))?.id ?? null}
      directUpdatedAt={manageContact.id === me.id ? undefined :
        chats.find(chat => chat.kind === 'direct' && chat.members.some(m => m.id === manageContact.id))?.updatedAt}
      onBack={() => setManageContact(null)} onForward={forwardShared}
      onMessage={() => { const person = manageContact; setManageContact(null); setManageMembers(null); setInfo(false); void startDirect(person) }}
      onOpenGroup={id => { setManageContact(null); setManageMembers(null); setInfo(false); openConversation(id) }}/>}
    {manageMembers && !manageContact && active?.kind === 'group' &&
      (manageMembers === 'changes' || active.members.find(member => member.id === me.id)?.admin) && <GoChatManageMembers conversationId={active.id}
      title={active.title} creatorId={active.creatorId} meId={me.id}
      startChanges={manageMembers === 'changes'}
      membershipKey={active.members.map(member => `${member.id}:${!!member.admin}`).join(',')}
      onClose={() => setManageMembers(null)} onAdd={() => setAddingMember(true)}
      onChanged={async () => { await loadInbox(); await fetchLatest(active.id) }}
      onHistoryShared={noticeId => setPendingMemberHistory(current => {
        const next = { ...current }; delete next[noticeId]; return next
      })}
      onMessage={person => { setManageMembers(null); setInfo(false); void startDirect(person) }}
      onContact={setManageContact}
      onOpenGroup={id => { setManageMembers(null); setInfo(false); openConversation(id) }}/>}
    {info && active?.kind === 'group' && pinPermissionsOpen && !selection && <GoChatGroupPermissions
      conversationId={active.id} members={active.members} meId={me.id}
      onAdminsChanged={async () => { await loadInbox(); await fetchLatest(active.id) }}
      allowed={groupSettingsAllowed} postingAllowed={postingAllowed} onPostingChange={allowed => void updateGroupPostingPermission(allowed)} error={groupSettingsError} onRetry={() => void retryGroupSettings()}
      pending={pinPermissionPending} onBack={() => setPinPermissionsOpen(false)} onChange={allowed => void updateGroupPinPermission(allowed)}/>}
    {exportChatId && active?.id === exportChatId && <GoChatExportDialog onClose={() => setExportChatId(null)} onExport={async (from, to) => {
      const history = await readChatHistory(active.id)
      const start = from ? new Date(from + 'T00:00:00').getTime() : -Infinity
      const end = to ? new Date(to + 'T00:00:00') : null
      if (end) end.setDate(end.getDate() + 1)
      const selected = history.filter(message => {
        const time = new Date(message.createdAt).getTime()
        return time >= start && time < (end?.getTime() ?? Infinity)
      })
      exportChatArchive(active.title, selected, me.id, message =>
        groupNoticeText(message.body, message.senderId, message.senderName, active, me.id))
    }}/>}
    {deleteChat && <GoChatDeleteChatDialog title={deleteChat.title} onClose={() => setDeleteChat(null)} onConfirm={async () => {
      const result = await supabase.rpc('chat_delete_personal', { p_conversation_id: deleteChat.id })
      if (result.error) return result.error.message
      forgetPersonalChat(deleteChat.id)
      setDeleteNotice(Date.now())
      void loadInbox(deleteChat.id)
      return null
    }}/>}
    {clearChatId && active?.id === clearChatId && <GoChatClearChatDialog title={chatName(active, me.id)} isGroup={active.kind === 'group'} onClose={() => setClearChatId(null)}
      onConfirm={async scope => {
        if (active.kind === 'group' && !active.members.find(member => member.id === me.id)?.admin) return 'Group admin required.'
        if (active.kind === 'direct') {
          queuePersonalClear(clearChatId)
          return null
        }
        if (scope === 'everyone') {
          if (active.kind !== 'group') return 'Group unavailable.'
          const response = await fetch('/api/gochat/groups/clear', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: clearChatId })
          })
          const body = await response.json()
          if (!response.ok) return body.error || 'Could not clear this group chat.'
        } else {
          const result = await supabase.rpc('chat_set_preference', { p_conversation_id: clearChatId, p_action: 'clear' })
          if (result.error) return result.error.message
        }
        if (selectedRef.current === clearChatId) {
          setMessages([])
          void fetchLatest(clearChatId)
          void refreshPins(clearChatId)
        }
        await loadInbox()
        return null
      }}/>}
    {exitGroup && <GoChatExitGroupDialog title={exitGroup.title}
      lastMember={active?.id === exitGroup.id && active.members.length === 1} onClose={() => setExitGroup(null)}
      onConfirm={() => confirmExitGroup(exitGroup)}/>}
    {historyNotice && pendingMemberHistory[historyNotice] !== undefined && <GoChatShareHistoryDialog
      available={pendingMemberHistory[historyNotice]} onClose={() => setHistoryNotice(null)}
      onShare={async count => {
        const result = await supabase.rpc('chat_share_member_history', { p_notice_id: historyNotice, p_count: count })
        if (result.error) return result.error.message
        setPendingMemberHistory(current => {
          const next = { ...current }
          delete next[historyNotice]
          return next
        })
        return null
      }}/>}
    {addingMember && active?.kind === 'group' && <GoChatAddMembersDialog candidates={memberCandidates}
      recentIds={chats.filter(chat => chat.kind === 'direct' && !!chat.lastMessage)
        .map(chat => chat.members.find(member => member.id !== me.id)?.id).filter((id): id is string => !!id)}
      loading={memberCandidatesLoading} loadError={memberCandidatesError} onClose={() => setAddingMember(false)}
      onAdd={async (ids, count) => {
        const result = await supabase.rpc('chat_add_members', {
          p_conversation_id: active.id, p_member_ids: ids, p_history_count: count
        })
        if (result.error) return result.error.message
        await loadInbox()
        return null
      }}/>}
    {groupNameEditor && <GoChatGroupNameDialog name={groupNameEditor.name} onClose={() => setGroupNameEditor(null)}
      onSave={async name => {
        const result = await supabase.rpc('chat_rename_group', { p_conversation_id: groupNameEditor.id, p_title: name })
        if (result.error) return result.error.message
        await loadInbox(groupNameEditor.id)
        return null
      }}/>}
    {pinDialog && <GoChatPinDialog replacing={pins.length >= 4} onClose={() => setPinDialog(null)} onConfirm={duration => void setMessagePin(pinDialog, duration)}/>}
    {cameraOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-label="Camera" className="w-full max-w-lg rounded-2xl bg-[#fdfdfa] p-4">
        <h2 className="mb-3 font-semibold">Camera</h2>
        <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
          <video ref={cameraVideo} autoPlay playsInline muted
            onLoadedData={event => setCameraReady(!!event.currentTarget.videoWidth && !!event.currentTarget.videoHeight)}
            className="h-full w-full -scale-x-100 object-contain"/>
          {!cameraReady && <p role="status" className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-white">
            {cameraError || 'Starting camera…'}
          </p>}
        </div>
        <div className="mt-3 flex justify-end gap-3">
          <button onClick={closeCamera}>Cancel</button>
          <button disabled={!cameraReady} onClick={() => void captureCamera()} className="rounded-lg bg-[#1d4b40] px-4 py-2 text-white disabled:opacity-50">Take photo</button>
        </div>
      </div>
    </div>}
    {pollOpen && <GoChatPollComposer question={pollQuestion} options={pollOptions}
      onQuestion={setPollQuestion} onOptions={setPollOptions}
      onClose={() => { setPollOpen(false); setPollQuestion(''); setPollOptions(['', '']) }}
      onCreate={createPoll}/>}
    {menuDialog && active && <GoChatMenuDialog key={`${active.id}:${menuDialog}`} mode={menuDialog} sidebar={menuDialog === 'search' && contactSearch}
      onClose={() => { setMenuDialog(null); setContactSearch(false) }} onSearch={async query => (await readChatHistory(active.id)).filter(message => !message.deletedAt && message.body.toLowerCase().includes(query.toLowerCase()))}
      onJump={message => { setMenuDialog(null); setContactSearch(false); void jumpToMessage(message.id, message) }}
      onTheme={color => { saveChatPrefs({ ...chatPrefs, themes: { ...chatPrefs.themes, [active.id]: color } }); setMenuDialog(null) }}
/>}
    {forwardId && <GoChatFileForwardPicker recipients={fileForwardRecipients} messageCount={forwardBatch.length || 1}
      caption={forwardingFile?.body ?? ''} busy={forwardBusy} error={fileForwardError}
      onClose={() => {
        if (forwardBusy) return
        if (forwardBatch.length && !sharedForward.current) setForwardSelection(forwardBatch)
        setForwardId(null); setForwardBatch([])
      }}
      onForward={(recipients, caption) => void (forwardingFile && forwardBatch.length <= 1
        ? forwardFile(recipients, caption) : forwardMessage(recipients, caption))}/>}
  </div>
}


function EmptyDirectConversation() {
  return <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, paddingBottom: 8 }}>
    <span style={{
      backgroundColor: 'rgba(255, 255, 255, 0.9)', color: 'rgba(0, 0, 0, 0.6)',
      borderRadius: 6, padding: '4px 12px', fontSize: 12, fontWeight: 600, lineHeight: '16px',
      boxShadow: '0 0 1px 1px rgba(0, 0, 0, 0.06), 0 1px 0 rgba(0, 0, 0, 0.05)',
    }}>Today</span>
    <div style={{
      width: 'fit-content', maxWidth: 'min(100%, 480px)', boxSizing: 'border-box', borderRadius: 7.5,
      backgroundColor: '#fff0d4', padding: '5px 12px 6px', textAlign: 'center',
      fontSize: 12.5, lineHeight: '21px', color: 'rgba(0, 0, 0, 0.6)',
      boxShadow: '0 1px 0.5px rgba(11, 20, 26, 0.13)',
    }}>
      <TbLock aria-hidden="true" size={12} style={{ display: 'inline-block', verticalAlign: '-1px', marginRight: 4 }}/>Messages and calls use encrypted connections. People with access to this chat can read messages and join calls.
    </div>
  </div>
}

function groupMemberNames(chat: Chat, viewerId: string) {
  return [...chat.members].sort((a, b) => Number(b.id === viewerId) - Number(a.id === viewerId))
    .map(member => member.id === viewerId ? 'You' : member.name).join(', ')
}

function groupNoticeText(body: string, senderId: string | null | undefined, senderName: string | null | undefined, chat: Chat, viewerId: string) {
  const actor = senderId === viewerId ? 'You' : senderName || chat.members.find(member => member.id === senderId)?.name || 'Someone'
  if (body === 'pinned a message' || body === 'unpinned a message' || body === 'left the group' || body.startsWith('removed ') || body.startsWith('added ') || body.startsWith('sent message history to ')) return `${actor} ${body}.`
  return body === 'created the group' ? `${actor} created the group "${chat.title}"` : `${actor} ${body}`
}

function chatPreview(chat: Chat, viewerId: string) {
  const last = chat.lastMessage
  if (!last) return 'Start a conversation'
  const call = last.kind === 'system' ? parseCallHistory(last.body) : null
  if (call) {
    const media = call.media === 'video' ? 'video' : 'voice'
    const label = call.status === 'missed' ? `Missed ${media} call` : call.status === 'declined' ? `${media === 'video' ? 'Video' : 'Voice'} call declined`
      : call.status === 'disconnected' ? `${media === 'video' ? 'Video' : 'Voice'} call disconnected` : `${media === 'video' ? 'Video' : 'Voice'} call ended`
    return call.seconds !== null ? `${label} · ${callDuration(call.seconds)}` : label
  }
  if (last.kind === 'system' && last.body === 'unpinned a message') return 'Activity unavailable'
  if (last.kind === 'system' && (chat.kind === 'group' || last.body === 'pinned a message' || last.body === 'unpinned a message')) {
    if (last.senderId === chat.creatorId && last.createdAt === chat.updatedAt && last.body.startsWith('added ')) {
      return groupNoticeText('created the group', chat.creatorId, null, chat, viewerId)
    }
    return groupNoticeText(last.body, last.senderId ?? (last.body === 'created the group' ? chat.creatorId : null), last.senderName, chat, viewerId)
  }
  return last.body
}

function chatListTime(date: string) {
  const value = new Date(date)
  const now = new Date()
  const day = dateKeyInTimeZone(value)
  if (day === dateKeyInTimeZone(now)) {
    return value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/[\u00a0\u202f]/g, ' ')
  }
  if (day === dateKeyInTimeZone(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return 'Yesterday'
  return value.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })
}

function chatDayLabel(date: string) {
  const day = new Date(date)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (day.toDateString() === today.toDateString()) return 'Today'
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function chatName(chat: Chat, me: string) { return chat.kind==='group' ? chat.title : chat.members.find(p=>p.id!==me)?.name || 'Conversation' }
function chatAvatarPerson(chat: Chat, viewerId: string, signedUrls: Record<string, string>) {
  const other = chat.members.find(person => person.id !== viewerId)
  return {
    name: chatName(chat, viewerId),
    avatar: chat.kind === 'group' ? signedUrls[chat.imagePath ?? ''] ?? null : other?.avatar ?? null,
    role: chat.kind === 'direct' ? other?.role : undefined,
  }
}
