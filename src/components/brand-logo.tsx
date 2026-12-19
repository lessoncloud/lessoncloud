export const BRAND_LOGO_DARK = '/logo/lessonic-icon-dark-square-1024.png';
export const BRAND_LOGO_LIGHT = '/logo/lessonic-icon-light-square-1024%20(1).png';

export function BrandLogo({
  variant = 'light',
  size = 32,
  className = '',
  alt = '',
}: {
  variant?: 'light' | 'dark';
  size?: number;
  className?: string;
  alt?: string;
}) {
  const src = variant === 'dark' ? BRAND_LOGO_DARK : BRAND_LOGO_LIGHT;
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      decoding="async"
      className={`brand-logo-mark ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  );
}
