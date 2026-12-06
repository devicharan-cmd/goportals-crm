'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Calendar, ImagePlus, MapPin, Pencil, Trash2, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Alert, Field } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/modal'
import { AddressPicker, type AddressValue } from '@/components/shared/AddressPicker'
import { ProfileImageControl } from '@/components/shared/ProfileImageControl'
import { errorMessage, formatDate, getInitials } from '@/lib/utils'
import type { Client } from '@/types/database'
import { InternationalPhoneField } from '@/components/shared/InternationalPhoneField'
import { TimezoneSelect } from '@/components/shared/TimezoneSelect'
import { validateMobilePhone, isValidTimeZone } from '@/lib/contact'
import { useSingleFlight } from '@/components/shared/useSingleFlight'
import { showSuccessToast } from '@/lib/ui-toast'

/**
 * Client edits their own basic details + address only. Platform/service/price are
 * restricted to staff — this form never touches them, and the DB (guard_client_update, 017)
 * rejects any other column even if someone tried.
 */
const PROFILE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PROFILE_IMAGE_MAX_BYTES = 5 * 1024 * 1024
const PROFILE_IMAGE_BUCKET = 'client-profile-images'

export function PortalProfileForm({ client, imageUrl }: { client: Client; imageUrl?: string | null }) {
  const router = useRouter()
  const runOnce = useSingleFlight()
  const savedForm = () => ({
    company_name:        client.company_name,
    gstin:                client.gstin ?? '',
    contact_name:         client.contact_name ?? '',
    contact_email:        client.contact_email ?? '',
    contact_phone:        client.contact_phone ?? '',
    timezone:             client.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Kolkata',
    whatsapp_group_link:  client.whatsapp_group_link ?? '',
  })
  const savedAddress = (): AddressValue => ({
    address_line: client.address_line ?? '', city: client.city ?? '', state: client.state ?? '',
    postal_code: client.postal_code ?? '', country: client.country ?? 'India',
    latitude: client.latitude, longitude: client.longitude, place_id: client.place_id, address_source: client.address_source,
  })
  const [form, setForm] = useState(savedForm)
  const [address, setAddress] = useState<AddressValue>(savedAddress)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  // Details are read-only until the client clicks "Update profile".
  const [editing, setEditing] = useState(false)
  const [addressKey, setAddressKey] = useState(0)  // remounts AddressPicker so Cancel restores the saved address
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const [currentImage, setCurrentImage] = useState<string | null>(imageUrl ?? null)
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [selectedImagePreview, setSelectedImagePreview] = useState<string | null>(null)
  const [imageDialogOpen, setImageDialogOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // After router.refresh() the server sends a fresh signed URL — use it.
  useEffect(() => { setCurrentImage(imageUrl ?? null) }, [imageUrl])

  useEffect(() => {
    if (!selectedImage) { setSelectedImagePreview(null); return }
    const url = URL.createObjectURL(selectedImage)
    setSelectedImagePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [selectedImage])

  function openImageDialog() {
    setImageError('')
    setSelectedImage(null)
    setImageDialogOpen(true)
  }

  function selectLogo(file?: File) {
    setImageError('')
    setSelectedImage(null)
    if (!file) return
    if (!PROFILE_IMAGE_TYPES.includes(file.type)) return setImageError('Choose a PNG, JPG, or WebP image.')
    if (file.size > PROFILE_IMAGE_MAX_BYTES) return setImageError('Image must be 5 MB or smaller.')
    setSelectedImage(file)
  }

  // The user confirms the selected file in the dialog before replacing the logo.
  async function uploadLogo() {
    if (!selectedImage || imageBusy) return
    setImageBusy(true)
    const supabase = createClient()
    // Keep one deterministic Storage object per client. Re-uploading replaces
    // that object's bytes instead of accumulating a new object per upload.
    const path = `${client.id}/company-profile`
    const oldPath = client.company_profile_image_path
    const { error: uploadError } = await supabase.storage.from(PROFILE_IMAGE_BUCKET).upload(path, selectedImage, {
      contentType: selectedImage.type, cacheControl: '0', upsert: true,
    })
    if (uploadError) {
      setImageBusy(false)
      return setImageError(uploadError.message.toLowerCase().includes('bucket not found')
        ? 'Logo storage is not configured for this Supabase project. Apply migration 059_client_company_profile_image.sql, then try again.'
        : errorMessage(uploadError))
    }
    const { error } = await supabase.from('clients').update({ company_profile_image_path: path }).eq('id', client.id)
    if (error) {
      // Only remove the upload if the database doesn't already point at it.
      if (path !== oldPath) await supabase.storage.from(PROFILE_IMAGE_BUCKET).remove([path])
      setImageBusy(false)
      return setImageError(errorMessage(error))
    }
    if (oldPath && oldPath !== path) await supabase.storage.from(PROFILE_IMAGE_BUCKET).remove([oldPath])
    setCurrentImage(URL.createObjectURL(selectedImage))
    setSelectedImage(null)
    setImageDialogOpen(false)
    setImageBusy(false)
    showSuccessToast('Company logo updated')
    router.refresh()
  }

  function cancelLogoUpload() {
    if (imageBusy) return
    setImageDialogOpen(false)
    setSelectedImage(null)
    setImageError('')
  }

  async function removeLogo() {
    if (imageBusy) return
    setImageError('')
    setImageBusy(true)
    const supabase = createClient()
    const { error } = await supabase.from('clients').update({ company_profile_image_path: null }).eq('id', client.id)
    if (error) {
      setImageBusy(false)
      return setImageError(errorMessage(error))
    }
    if (client.company_profile_image_path) await supabase.storage.from(PROFILE_IMAGE_BUCKET).remove([client.company_profile_image_path])
    setCurrentImage(null)
    setImageBusy(false)
    setImageDialogOpen(false)
    showSuccessToast('Company logo removed')
    router.refresh()
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    const contactName = form.contact_name.trim()
    const contactEmail = form.contact_email.trim()
    if (!contactName) {
      setSaving(false)
      return setError('Contact name is required.')
    }
    if (!contactEmail) {
      setSaving(false)
      return setError('Contact email is required.')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      setSaving(false)
      return setError('Enter a valid contact email.')
    }
    const phoneError = validateMobilePhone(form.contact_phone)
    if (phoneError) {
      setSaving(false)
      return setError(phoneError)
    }
    if (!isValidTimeZone(form.timezone)) {
      setSaving(false)
      return setError('Select a valid timezone.')
    }
    const supabase = createClient()
    const updates: Partial<Client> = {
      company_name:        form.company_name.trim(),
      gstin:                form.gstin.trim() || null,
      contact_name:         contactName,
      contact_email:        contactEmail,
      contact_phone:        form.contact_phone.trim() || null,
      timezone:             form.timezone,
      whatsapp_group_link:  form.whatsapp_group_link.trim() || null,
      address_line: address.address_line.trim() || null,
      city: address.city.trim() || null,
      state: address.state.trim() || null,
      postal_code: address.postal_code.trim() || null,
      country: address.country.trim() || null,
      latitude: address.latitude,
      longitude: address.longitude,
      place_id: address.place_id,
      address_source: address.address_source,
    }
    const { error } = await supabase.from('clients').update(updates).eq('id', client.id)
    setSaving(false)
    if (error) return setError(errorMessage(error))
    setSaved(true)
    setEditing(false)
    router.refresh()
  }

  function startEditing() {
    setSaved(false)
    setError('')
    setEditing(true)
  }

  function cancelEditing() {
    setForm(savedForm())
    setAddress(savedAddress())
    setAddressKey(k => k + 1)
    setError('')
    setEditing(false)
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <section className="content-card self-start overflow-visible" aria-labelledby="brand-logo-title">
        {/* Brand banner with the square logo overlapping its bottom edge */}
        <div className="h-24 rounded-t-xl bg-gradient-to-br from-[#0A6F94] via-[#034C68] to-[#022B3B]" />
        <div className="-mt-14 flex flex-col items-center px-5 pb-6 text-center">
            <div className="relative">
            <ProfileImageControl
              busy={imageBusy}
              onClick={openImageDialog}
              label={currentImage ? 'Change company logo' : 'Add company logo'}
            className="flex h-28 w-28 items-center justify-center rounded-xl bg-gradient-to-br from-[#0A6F94] to-[#022B3B] text-4xl font-bold text-white shadow-lg ring-4 ring-white transition"
            >
              {currentImage
                ? <Image src={currentImage} alt={`${form.company_name} logo`} width={112} height={112} sizes="112px" quality={80} unoptimized={currentImage.startsWith('blob:')} className="h-full w-full object-cover" />
                : getInitials(form.company_name)}
            </ProfileImageControl>

            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
                   onChange={e => { selectLogo(e.target.files?.[0]); e.currentTarget.value = '' }} />
          </div>

          <h2 id="brand-logo-title" className="mt-4 w-full break-words text-xl font-bold leading-tight text-slate-900">
            {form.company_name.trim() || 'Your company'}
          </h2>
          {form.contact_name.trim() && <p className="mt-1 text-sm text-slate-500">{form.contact_name.trim()}</p>}
          {imageError && !imageDialogOpen && <p role="alert" className="field-error">{imageError}</p>}

          <div className="mt-5 w-full space-y-2 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            {(address.city.trim() || address.state.trim()) && (
              <p className="flex items-center justify-center gap-2">
                <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                <span className="truncate">{[address.city.trim(), address.state.trim()].filter(Boolean).join(', ')}</span>
              </p>
            )}
            <p className="flex items-center justify-center gap-2">
              <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
              <span>Client since {formatDate(client.approved_at ?? client.created_at)}</span>
            </p>
          </div>
        </div>
      </section>

      <form onSubmit={event => void runOnce('save-profile', () => submit(event))} className="content-card min-w-0 space-y-6 p-5 sm:p-6">
        {error && <Alert>{error}</Alert>}
        {saved && <Alert tone="success">Saved.</Alert>}
        <fieldset disabled={!editing} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company / brand name" required className="sm:col-span-2">
            <input className="form-field disabled:!bg-slate-50/70 disabled:!text-slate-700" required value={form.company_name} onChange={e => setForm({ ...form, company_name: e.target.value })} />
          </Field>
          <Field label="Contact name" required><input className="form-field disabled:!bg-slate-50/70 disabled:!text-slate-700" required value={form.contact_name} onChange={e => setForm({ ...form, contact_name: e.target.value })} /></Field>
          <Field label="Contact email" required><input className="form-field disabled:!bg-slate-50/70 disabled:!text-slate-700" type="email" required value={form.contact_email} onChange={e => setForm({ ...form, contact_email: e.target.value })} /></Field>
          <Field label="Mobile number" required>
            <InternationalPhoneField value={form.contact_phone} disabled={!editing} onChange={value => setForm({ ...form, contact_phone: value })} />
          </Field>
          <Field label="Timezone" required>
            <TimezoneSelect value={form.timezone} onChange={value => setForm({ ...form, timezone: value })} disabled={!editing} />
          </Field>
          <Field label="GSTIN"><input className="form-field uppercase disabled:!bg-slate-50/70 disabled:!text-slate-700" value={form.gstin} onChange={e => setForm({ ...form, gstin: e.target.value })} /></Field>
          <Field label="WhatsApp group link" className="sm:col-span-2"><input className="form-field disabled:!bg-slate-50/70 disabled:!text-slate-700" value={form.whatsapp_group_link} onChange={e => setForm({ ...form, whatsapp_group_link: e.target.value })} /></Field>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <p className="mb-3 text-sm font-semibold text-slate-800">Business address</p>
          {/* The map isn't a form control, so block clicks on it while locked. */}
          <div className={editing ? undefined : 'pointer-events-none select-none'}>
            <AddressPicker key={addressKey} value={address} onChange={setAddress} />
          </div>
        </div>
        </fieldset>

        <p className="text-xs text-slate-400">
          Platforms, services and pricing are set by your GoPortals account manager and can&apos;t be changed here.
        </p>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
          {editing ? (
            <>
              <Button type="button" variant="secondary" onClick={cancelEditing} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>Save changes</Button>
            </>
          ) : (
            <Button type="button" onClick={startEditing}><Pencil className="h-4 w-4" /> Update profile</Button>
          )}
        </div>
      </form>

      <Modal
        open={imageDialogOpen}
        onClose={cancelLogoUpload}
        title={currentImage ? 'Update company logo' : 'Add company logo'}
        titleClassName="text-2xl"
        closeButtonClassName="h-10 w-10 rounded-full text-slate-500 hover:bg-[#EAF4F8] hover:text-[#034C68] hover:rotate-90 active:scale-95"
        closeIconClassName="h-5 w-5"
      >
        <div className="space-y-5">
          <div className="flex items-center gap-5 rounded-2xl border-2 border-dashed border-[#9FCCDE] bg-gradient-to-r from-[#EAF4F8]/70 to-white p-5 transition hover:border-[#63A9C4] sm:gap-6 sm:p-6">
            <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#0A6F94] to-[#022B3B] text-3xl font-bold text-white shadow-lg ring-4 ring-white sm:h-24 sm:w-24 sm:text-4xl">
              {selectedImagePreview || currentImage
                ? <Image src={selectedImagePreview ?? currentImage ?? ''} alt={selectedImage ? 'Selected company logo preview' : 'Current company logo'} width={96} height={96} sizes="96px" quality={80} unoptimized={Boolean(selectedImagePreview?.startsWith('blob:') || currentImage?.startsWith('blob:'))} className="h-full w-full object-cover" />
                : getInitials(form.company_name) }
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-all text-base font-semibold text-slate-900">{selectedImage?.name ?? (currentImage ? 'Current company logo' : 'No image selected')}</p>
              <p className="mt-1 text-sm text-slate-500">{selectedImage ? `${(selectedImage.size / 1024 / 1024).toFixed(2)} MB` : currentImage ? 'Choose a new image to replace this logo' : 'PNG, JPG, or WebP · Max 5 MB'}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => fileInput.current?.click()} disabled={imageBusy}>
                <ImagePlus className="h-4 w-4" /> {selectedImage ? 'Choose another' : 'Choose image'}
              </Button>
            </div>
          </div>
          {imageError && <Alert>{imageError}</Alert>}
          <div className="flex justify-end gap-2">
            {currentImage && !selectedImage && (
              <Button type="button" variant="ghost" className="mr-auto text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => void runOnce('remove-logo', removeLogo)} loading={imageBusy}>
                <Trash2 className="mr-2 h-4 w-4" /> Remove logo
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={cancelLogoUpload} disabled={imageBusy}>Cancel</Button>
            <Button type="button" onClick={() => void runOnce('upload-logo', uploadLogo)} loading={imageBusy} disabled={!selectedImage || imageBusy}>
              {!imageBusy && <Upload className="mr-2 h-4 w-4" />} Upload logo
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
