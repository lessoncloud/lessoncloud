import type { Config } from 'tailwindcss';

/** Colours are named after their job; the values are CSS variables in app/globals.css. */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ground: 'var(--ground)',
        surface: 'var(--surface)',
        line: { DEFAULT: 'var(--line)', strong: 'var(--line-strong)' },
        ink: { DEFAULT: 'var(--ink)', dim: 'var(--ink-dim)', faint: 'var(--ink-faint)' },
        brand: { DEFAULT: 'var(--brand)', dark: 'var(--brand-dark)', tint: 'var(--brand-tint)' },
        night: { DEFAULT: 'var(--night)', raised: 'var(--night-raised)' },
        good: { DEFAULT: 'var(--good)', tint: 'var(--good-tint)' },
        warn: { DEFAULT: 'var(--warn)', tint: 'var(--warn-tint)' },
        bad: { DEFAULT: 'var(--bad)', tint: 'var(--bad-tint)' },
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Segoe UI', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'Menlo', 'monospace'],
      },
      borderRadius: { control: '8px', card: '12px' },
      boxShadow: { float: '0 16px 48px rgb(22 27 46 / 0.18)' },
    },
  },
};

export default config;
