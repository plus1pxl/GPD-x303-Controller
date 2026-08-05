interface DigitalReadoutProps {
  value: string
  unit: string
  label: string
  active: boolean
  tone?: 'primary' | 'neutral'
  size?: 'lg' | 'md'
}

export function DigitalReadout({
  value,
  unit,
  label,
  active,
  tone = 'neutral',
  size = 'md',
}: DigitalReadoutProps) {
  const valueColor = !active
    ? 'text-muted-foreground/50'
    : tone === 'primary'
      ? 'text-readout readout-glow'
      : 'text-foreground'

  return (
    <div className="flex flex-col items-start rounded-md bg-bezel px-3 py-2 panel-inset">
      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <div className="flex items-baseline gap-1 tabular-nums">
        <span
          className={`font-mono font-medium leading-none ${valueColor} ${
            size === 'lg' ? 'text-4xl' : 'text-2xl'
          }`}
        >
          {value}
        </span>
        <span className="font-mono text-xs text-muted-foreground">{unit}</span>
      </div>
    </div>
  )
}
