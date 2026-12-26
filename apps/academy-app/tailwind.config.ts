import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: 'var(--bg)',
        surface: 'var(--surface)',
        ink: {
          DEFAULT: 'var(--fg)',
          dim: 'var(--fg-dim)',
          faint: 'var(--fg-faint)',
        },
        brand: {
          DEFAULT: 'var(--brand)',
          dim: 'var(--brand-dim)',
        },
        hairline: 'var(--line)',
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Instrument Serif', 'ui-serif', 'Georgia', 'serif'],
      },
      borderRadius: {
        control: '8px',
        card: '12px',
        surface: '16px',
      },
    },
  },
};

export default config;
