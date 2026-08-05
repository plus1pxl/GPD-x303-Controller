'use client'

import { Check, Copy, Download, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { CHANNEL_ACCENT } from '@/lib/mock-data'
import type { Channel, Preset } from '@/lib/types'

interface PresetsViewProps {
  presets: Preset[]
  channels: Channel[]
  onApply: (preset: Preset) => void
  onSave: (name: string) => void
  onUpdate: (id: string) => void
  onRename: (id: string, name: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}

export function PresetsView({
  presets,
  channels,
  onApply,
  onSave,
  onUpdate,
  onRename,
  onDuplicate,
  onDelete,
}: PresetsViewProps) {
  const [applied, setApplied] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [showSave, setShowSave] = useState(false)
  const [saveName, setSaveName] = useState('')

  const flash = (id: string) => {
    setApplied(id)
    setTimeout(() => setApplied((cur) => (cur === id ? null : cur)), 1500)
  }

  const handleLoad = (preset: Preset) => {
    onApply(preset)
    flash(preset.id)
  }

  const startRename = (preset: Preset) => {
    setEditingId(preset.id)
    setDraftName(preset.name)
  }

  const commitRename = (id: string) => {
    if (draftName.trim()) onRename(id, draftName)
    setEditingId(null)
  }

  const commitSave = () => {
    onSave(saveName)
    setSaveName('')
    setShowSave(false)
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      {/* Save current settings */}
      <div className="rounded-xl border border-border bg-card p-4 panel-inset">
        {showSave ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              autoFocus
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) commitSave()
                if (e.key === 'Escape') setShowSave(false)
              }}
              placeholder="Preset name"
              className="h-12 flex-1 rounded-md border border-border bg-bezel px-3 font-mono text-base text-foreground outline-none focus:ring-2 focus:ring-ring panel-inset"
              aria-label="New preset name"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={commitSave}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md border border-transparent bg-primary px-4 font-mono text-sm font-semibold uppercase tracking-widest text-primary-foreground active:opacity-90 sm:flex-none"
              >
                <Check className="h-5 w-5" /> Save
              </button>
              <button
                type="button"
                onClick={() => setShowSave(false)}
                className="flex h-12 w-12 items-center justify-center rounded-md border border-border bg-panel-raised text-muted-foreground active:bg-secondary"
                aria-label="Cancel"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowSave(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-md border border-border bg-panel-raised font-mono text-sm font-semibold uppercase tracking-widest active:bg-secondary"
          >
            <Plus className="h-5 w-5 text-primary" />
            Save Current Settings as Preset
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {presets.map((preset) => (
          <div key={preset.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 panel-inset">
            {/* Title / rename */}
            <div className="flex items-start justify-between gap-2">
              {editingId === preset.id ? (
                <input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={() => commitRename(preset.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) commitRename(preset.id)
                    if (e.key === 'Escape') setEditingId(null)
                  }}
                  className="h-9 w-full rounded-md border border-border bg-bezel px-2 font-mono text-base font-semibold text-foreground outline-none focus:ring-2 focus:ring-ring"
                  aria-label="Rename preset"
                />
              ) : (
                <div className="min-w-0">
                  <h2 className="truncate font-mono text-base font-semibold">{preset.name}</h2>
                  <p className="truncate text-sm text-muted-foreground">{preset.description}</p>
                </div>
              )}
              {preset.builtIn && editingId !== preset.id && (
                <span className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                  Factory
                </span>
              )}
            </div>

            {/* Channel summary */}
            <div className="grid grid-cols-2 gap-2">
              {preset.channels.map((c, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 rounded-md border border-border bg-bezel px-2.5 py-2 panel-inset"
                  style={{ opacity: c.output ? 1 : 0.5 }}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: CHANNEL_ACCENT[i + 1] }}
                    aria-hidden
                  />
                  <div className="min-w-0 font-mono text-xs leading-tight">
                    <div className="flex items-center gap-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                      CH{i + 1}
                      <span style={{ color: c.mode === 'CC' ? 'var(--cc)' : 'var(--cv)' }}>{c.mode ?? 'CV'}</span>
                      {!c.output && <span>· off</span>}
                    </div>
                    <div className="tabular-nums">
                      {c.setVoltage.toFixed(1)}V · {c.setCurrent.toFixed(2)}A
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="mt-auto flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleLoad(preset)}
                className="flex h-12 items-center justify-center gap-2 rounded-lg border border-border bg-panel-raised font-mono text-sm font-semibold uppercase tracking-widest active:bg-secondary"
              >
                {applied === preset.id ? (
                  <>
                    <Check className="h-5 w-5 text-primary" /> Loaded
                  </>
                ) : (
                  <>
                    <Download className="h-5 w-5" /> Load
                  </>
                )}
              </button>

              <div className="grid grid-cols-4 gap-2">
                <PresetAction label="Update" onClick={() => onUpdate(preset.id)}>
                  <Save className="h-4 w-4" />
                </PresetAction>
                <PresetAction label="Rename" onClick={() => startRename(preset)}>
                  <Pencil className="h-4 w-4" />
                </PresetAction>
                <PresetAction label="Duplicate" onClick={() => onDuplicate(preset.id)}>
                  <Copy className="h-4 w-4" />
                </PresetAction>
                {confirmDelete === preset.id ? (
                  <PresetAction
                    label="Confirm"
                    danger
                    onClick={() => {
                      onDelete(preset.id)
                      setConfirmDelete(null)
                    }}
                  >
                    <Check className="h-4 w-4" />
                  </PresetAction>
                ) : (
                  <PresetAction label="Delete" danger onClick={() => setConfirmDelete(preset.id)}>
                    <Trash2 className="h-4 w-4" />
                  </PresetAction>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function PresetAction({
  label,
  onClick,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`flex h-11 flex-col items-center justify-center gap-0.5 rounded-md border font-mono text-[9px] uppercase tracking-wider active:bg-secondary ${
        danger
          ? 'border-border text-[var(--danger)]'
          : 'border-border bg-panel-raised text-muted-foreground'
      }`}
    >
      {children}
      {label}
    </button>
  )
}
