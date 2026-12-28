/** Rising architectural steps, lit from the upper left. */
export function StepsArt({ className }: { className?: string }) {
  const steps = [0, 1, 2, 3, 4];
  return (
    <svg viewBox="0 0 240 240" preserveAspectRatio="xMaxYMax slice" aria-hidden className={className}>
      <rect width="240" height="240" fill="#EFF6FF" />
      {steps.map((i) => {
        const x = 20 + i * 44;
        const top = 188 - i * 34;
        return (
          <g key={i}>
            {/* tread, riser and side in three tones of one blue */}
            <path d={`M${x} ${top} l22 -13 h44 l-22 13z`} fill="#DCE9FE" />
            <path d={`M${x} ${top} h44 V240 H${x}z`} fill={i === 4 ? "#1D4ED8" : ["#A9C3F8", "#86A9F4", "#5F8AED", "#3B6AE2"][i]} />
          </g>
        );
      })}
      <path d="M20 188 h44 v-34 h44 v-34 h44 v-34 h44 v-34 h44" fill="none" stroke="#1D4ED8" strokeWidth="2" />
      <path d="M218 52 V22 M218 22 l14 7 l-14 7" fill="none" stroke="#1D4ED8" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Contour lines crossed by surveyed plot boundaries. */
export function ContoursArt({ className }: { className?: string }) {
  const rings = [0, 1, 2, 3, 4, 5, 6];
  return (
    <svg viewBox="0 0 240 240" preserveAspectRatio="xMidYMid slice" aria-hidden className={className}>
      <rect width="240" height="240" fill="#ECFDF5" />
      <path d="M84 96 L150 78 L168 132 L98 150Z" fill="#BFE6DC" />
      <g fill="none" stroke="#0F766E">
        {rings.map((i) => {
          const s = 0.3 + i * 0.27;
          return (
            <path
              key={i}
              d="M0 -62 C36 -66 74 -40 72 -4 C70 32 44 40 24 58 C2 76 -40 66 -62 38 C-82 12 -66 -20 -46 -36 C-30 -50 -20 -60 0 -62Z"
              transform={`translate(${128 - i * 3} ${112 + i * 4}) rotate(${i * 5}) scale(${s})`}
              strokeWidth={1.1 / s}
              opacity={0.75 - i * 0.07}
            />
          );
        })}
        <path
          d="M84 96 L150 78 L168 132 L98 150Z M150 78 L226 58 M168 132 L240 112 M98 150 L112 204 L182 186 L168 132 M84 96 L30 111 L44 164 L98 150 M112 204 L120 240 M182 186 L240 170"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </g>
      {[
        [84, 96],
        [150, 78],
        [168, 132],
        [98, 150],
      ].map(([x, y]) => (
        <rect key={`${x}`} x={x - 4} y={y - 4} width="8" height="8" rx="2" fill="#fff" stroke="#0F766E" strokeWidth="2" />
      ))}
    </svg>
  );
}
