/** Line icons for VR and AR, drawn to match lucide's 24px, 2px-stroke style. */
type IconProps = { size?: number; className?: string; 'aria-hidden'?: boolean };

/** A VR headset: the visor with two lenses and a nose cut-out. */
export function VRHeadsetIcon({ size = 16, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d="M2 9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-3.2a2 2 0 0 1-1.7-.95l-.6-.95a1.75 1.75 0 0 0-3 0l-.6.95A2 2 0 0 1 8.2 18H5a3 3 0 0 1-3-3Z" />
      <circle cx="7.5" cy="12" r="1.6" />
      <circle cx="16.5" cy="12" r="1.6" />
    </svg>
  );
}

/** A VR headset beside a cube in brackets: "open in VR or AR". */
export function VRARIcon({ size = 16, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d="M3 4V3h1M20 3h1v1M21 20v1h-1M4 21H3v-1" />
      <path d="M5 9.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2.4a1.5 1.5 0 0 1-1.25-.67l-.35-.53a1.2 1.2 0 0 0-2 0l-.35.53a1.5 1.5 0 0 1-1.25.67H7a2 2 0 0 1-2-2Z" />
      <circle cx="8.75" cy="12" r="1" />
      <circle cx="15.25" cy="12" r="1" />
    </svg>
  );
}

/** AR: a cube standing in brackets, as if placed in the room. */
export function ARCubeIcon({ size = 16, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3" />
      <path d="m12 7 5 2.75v5.5L12 18l-5-2.75v-5.5Z" />
      <path d="M7 9.75 12 12.5l5-2.75M12 12.5V18" />
    </svg>
  );
}
