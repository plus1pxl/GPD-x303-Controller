'use client'

import { LayoutGrid, LineChart, Save, Settings } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type View = 'dashboard' | 'history' | 'presets' | 'settings'

const items: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'history', label: 'History', icon: LineChart },
  { id: 'presets', label: 'Presets', icon: Save },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export function BottomNav({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <nav className="sticky bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] items-stretch gap-1 px-2 py-2 sm:gap-2 sm:px-4">
        {items.map((item) => {
          const active = view === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg font-mono text-[11px] uppercase tracking-widest transition-colors ${
                active
                  ? 'bg-secondary text-foreground'
                  : 'text-muted-foreground active:bg-secondary/60'
              }`}
            >
              <Icon className="h-5 w-5" style={active ? { color: 'var(--primary)' } : undefined} />
              {item.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
