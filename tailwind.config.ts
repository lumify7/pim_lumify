import type { Config } from 'tailwindcss';

// Tokens extraídos de lumify-dashboard.html (:root)
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: 'var(--bg-base)',
        card: { DEFAULT: 'var(--bg-card)', hover: 'var(--bg-card-hover)' },
        sidebar: 'var(--bg-sidebar)',
        surface: 'var(--bg-surface)',
        input: 'var(--bg-input)',
        accent: { DEFAULT: 'var(--accent)', hover: 'var(--accent-hover)', soft: 'var(--accent-soft)', glow: 'var(--accent-glow)' },
        line: { DEFAULT: 'var(--border)', active: 'var(--border-active)' },
        fg: { DEFAULT: 'var(--text-primary)', secondary: 'var(--text-secondary)', muted: 'var(--text-muted)' },
        success: { DEFAULT: 'var(--success)', soft: 'var(--success-soft)' },
        warning: { DEFAULT: 'var(--warning)', soft: 'var(--warning-soft)' },
        danger: { DEFAULT: 'var(--danger)', soft: 'var(--danger-soft)' },
        info: { DEFAULT: 'var(--info)', soft: 'var(--info-soft)' },
      },
      fontFamily: {
        sans: ['var(--font-dm-sans)', 'DM Sans', 'sans-serif'],
        mono: ['var(--font-dm-mono)', 'DM Mono', 'monospace'],
      },
      borderRadius: { DEFAULT: '10px', lg: '14px' },
      spacing: { sidebar: '240px', topbar: '60px' },
    },
  },
  plugins: [],
};

export default config;
