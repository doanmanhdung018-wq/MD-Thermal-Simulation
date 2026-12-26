/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ansys: {
          bg: '#181b20',
          panel: '#20242b',
          panelAlt: '#262b33',
          border: '#343b46',
          accent: '#ffb71b',
          blue: '#3b82f6',
          text: '#e5e7eb',
          muted: '#9ca3af',
        },
      },
    },
  },
  plugins: [],
};
