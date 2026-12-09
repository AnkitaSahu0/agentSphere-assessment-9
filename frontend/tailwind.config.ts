import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        obsidian: {
          950: '#090B0E',
          900: '#101319',
          850: '#161B22',
          800: '#1E242E',
          700: '#2A3240',
        },
        signal: {
          500: '#FF4F1F',
          600: '#E63D10',
          400: '#FF7048',
        },
      },
    },
  },
  plugins: [],
};

export default config;
