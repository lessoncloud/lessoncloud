import { modelLabPath, sceneBuilderPath, experienceGalleryPath } from '../lib/studio-paths';
import type { ReactNode } from 'react';

type IconProps = { size?: number; strokeWidth?: number; className?: string };

function Mark({
  size = 20,
  strokeWidth = 1.7,
  className,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function ModelLabIcon(props: IconProps) {
  return (
    <Mark {...props}>
      <path d="M11 2 2 7v10l9 5 9-5V7Z" />
      <path d="m2 7 9 5v10" />
      <path d="m11 12 9-5" />
      <path d="m14.5 9.5 4-5" />
      <circle cx="19" cy="4.5" r="3.2" fill="currentColor" stroke="#fff" strokeWidth="1.3" />
    </Mark>
  );
}

export function SceneBuilderIcon(props: IconProps) {
  return (
    <Mark {...props}>
      <path d="m2 15 10 5 10-5v3l-10 5-10-5Z" />
      <path d="m2 15 5-2.5M14 11l8 4" />
      <path d="m4 5 5-2.5L14 5v6l-5 2.5L4 11Z" />
      <path d="m4 5 5 2.5v6M9 7.5 14 5" />
      <path d="M19 3v6m-3-3h6" strokeWidth="2.2" />
    </Mark>
  );
}

export function ExperienceGalleryIcon(props: IconProps) {
  return (
    <Mark {...props}>
      <rect x="5" y="5" width="14" height="14" rx="3" />
      <path d="M1.5 8v8m21-8v8" strokeWidth="2" />
      <path d="M10.5 9v6l4.5-3Z" fill="currentColor" strokeWidth="1.2" />
    </Mark>
  );
}

export const studioTools = {
  model: {
    href: modelLabPath,
    label: '3D Model Lab',
    icon: ModelLabIcon,
    detail: 'Label a 3D model and add questions',
  },
  scene: {
    href: sceneBuilderPath,
    label: 'Build Simulation',
    beta: true,
    icon: SceneBuilderIcon,
    detail: 'Combine models, or describe a simulation and AI builds it',
  },
  gallery: {
    href: experienceGalleryPath,
    label: 'Experience Gallery',
    icon: ExperienceGalleryIcon,
    detail: 'Explore ready-to-use 3D experiences',
  },
};
