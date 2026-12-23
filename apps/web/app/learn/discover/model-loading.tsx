import { BrandLogo } from '../../../components/brand-logo';

export function ModelLoading({ percent }: { percent?: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
      <BrandLogo animated size={96} />
      <progress
        aria-label="Model download"
        className="mt-3 h-1.5 w-48 overflow-hidden rounded-full accent-brand"
        max={100}
        value={percent}
      />
      <p className="mt-3 text-sm font-medium tabular-nums text-ink-dim">
        {percent === 100
          ? 'Preparing model…'
          : percent === undefined
            ? 'Loading model…'
            : `Loading model · ${percent}%`}
      </p>
    </div>
  );
}
