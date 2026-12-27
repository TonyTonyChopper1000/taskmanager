import { Activity, AudioLines, Layers, Map, Waypoints, type LucideIcon } from "lucide-react";

/** Four connected squares, drawn on Lucide's 24px grid and stroke. */
function ConnectedSquares({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <rect x="3" y="3" width="6" height="6" rx="1" />
      <rect x="15" y="3" width="6" height="6" rx="1" />
      <rect x="3" y="15" width="6" height="6" rx="1" />
      <rect x="15" y="15" width="6" height="6" rx="1" />
      <path d="M9 6h6M9 18h6M6 9v6M18 9v6" />
    </svg>
  );
}

export const KONU_ICONS: Record<string, LucideIcon | typeof ConnectedSquares> = {
  pulse: Activity,
  gis: Map,
  v2: Layers,
  ai: Waypoints,
  voice: AudioLines,
  hub: ConnectedSquares,
};
