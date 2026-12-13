/**
 * A room's colours come from what it is playing: its cover or its picture, blurred and spread huge
 * behind the page, under a scrim that keeps text readable, with a fine grain over it. It drifts
 * slowly while something plays and stands still when it pauses (and for reduced motion).
 *
 * The blur is made small and then scaled up: a blur costs by the pixels it covers, and browsers
 * that blur on the processor (WebKit on Windows, measured 6 frames a second with a full-size
 * 90px blur) redo it whenever anything on the page repaints. A tenth of the size is a hundredth
 * of the work, for the same soft light. The grain is drawn plainly, not blended: blending it over
 * the moving light cost Chromium a quarter of its frames.
 *
 * @param children what to blur: an <img> or a drawn cover, sized to fill
 * @param playing  whether the room is playing (the drift follows it)
 */
export function RoomAmbient({ children, playing = false }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* 124% of the room, drawn at a tenth of that and scaled up ten times */}
      <div className="absolute -top-[12%] -left-[12%] size-[12.4%] origin-top-left scale-[10]">
        {/* The drift moves the blurred picture (never changes it), four steps a second: a pixel or
            so each time, as smooth to the eye as every frame, and the page is redrawn only then
            (Firefox drawing without a graphics card: 11 frames a second moving every frame, 43 so) */}
        <div
          className={`size-full motion-safe:animate-[ambient-drift_24s_steps(96)_infinite_alternate] ${
            playing ? '' : '[animation-play-state:paused]'
          }`}
        >
          <div className="size-full opacity-60 blur-[9px] saturate-[1.25] [&>*]:size-full [&>*]:object-cover">
            {children}
          </div>
        </div>
      </div>
      <div className="absolute inset-0 bg-linear-to-b from-background/25 via-background/70 to-background" />
      <svg className="absolute inset-0 size-full opacity-[0.06]">
        <filter id="room-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
            stitchTiles="stitch"
          />
          {/* Grey: a texture, not colour */}
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#room-grain)" />
      </svg>
    </div>
  )
}
