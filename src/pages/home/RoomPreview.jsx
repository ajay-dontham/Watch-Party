import { Play } from 'lucide-react'

const VIEWERS = [
  { initial: 'A', color: 'bg-violet-500' },
  { initial: 'R', color: 'bg-fuchsia-500' },
  { initial: 'M', color: 'bg-sky-500' },
]

const MESSAGES = [
  { name: 'Ravi', color: 'text-fuchsia-300', text: 'This scene gets me every time' },
  { name: 'Meera', color: 'text-sky-300', text: 'Pause? Getting snacks, back in 2 min' },
]

/** A decorative picture of a watch room. Purely illustrative, so hidden from assistive technology. */
export function RoomPreview() {
  return (
    <div aria-hidden className="relative select-none">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-primary/25 blur-3xl" />

      <div className="relative overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-black/50">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">Friday movie night</p>
            <p className="font-mono text-xs tracking-widest text-muted-foreground">7A4GLQ</p>
          </div>
          <div className="flex -space-x-2">
            {VIEWERS.map(({ initial, color }) => (
              <span
                key={initial}
                className={`flex size-7 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-card ${color}`}
              >
                {initial}
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex aspect-video items-center justify-center bg-linear-to-br from-violet-950 via-slate-950 to-fuchsia-950">
          <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
            <span className="size-1.5 rounded-full bg-success" />
            In sync
          </span>
          <span className="flex size-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <Play className="size-6 translate-x-0.5 fill-white text-white" />
          </span>

          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-linear-to-t from-black/70 to-transparent px-4 pt-8 pb-3 text-xs text-white/80 tabular-nums">
            <span>42:17</span>
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
              <span className="block h-full w-2/5 rounded-full bg-brand" />
            </span>
            <span>1:48:02</span>
          </div>
        </div>

        <ul className="space-y-2 px-4 py-3 text-sm">
          {MESSAGES.map(({ name, color, text }) => (
            <li key={name} className="truncate">
              <span className={`font-medium ${color}`}>{name}</span>{' '}
              <span className="text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
