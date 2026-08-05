'use client'

import { AlertTriangle, Info, OctagonX } from 'lucide-react'
import type { HistoryEntry } from '@/lib/types'

const levelStyles: Record<HistoryEntry['level'], { color: string; Icon: typeof Info }> = {
  info: { color: 'var(--primary)', Icon: Info },
  warn: { color: 'var(--cc)', Icon: AlertTriangle },
  danger: { color: 'var(--danger)', Icon: OctagonX },
}

export function HistoryView({ history }: { history: HistoryEntry[] }) {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-xl border border-border bg-card p-4 panel-inset">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-mono text-sm font-semibold uppercase tracking-widest">Event Log</h2>
          <span className="font-mono text-[10px] text-muted-foreground">{history.length} entries</span>
        </div>

        <ol className="flex flex-col gap-1.5">
          {history.map((entry) => {
            const { color, Icon } = levelStyles[entry.level]
            return (
              <li
                key={entry.id}
                className="flex items-center gap-3 rounded-md border border-border bg-panel px-3 py-2.5"
              >
                <Icon className="h-4 w-4 shrink-0" style={{ color }} aria-hidden />
                <span className="w-20 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                  {entry.time}
                </span>
                <span
                  className="w-12 shrink-0 rounded bg-bezel py-0.5 text-center font-mono text-[10px] text-muted-foreground"
                >
                  {entry.channel === 'ALL' ? 'ALL' : `CH${entry.channel}`}
                </span>
                <span className="flex-1 truncate font-mono text-xs">{entry.event}</span>
                <span className="hidden truncate font-mono text-[11px] text-muted-foreground sm:block sm:max-w-[40%]">
                  {entry.detail}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
