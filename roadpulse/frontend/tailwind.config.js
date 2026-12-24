/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        pulse: {
          bg: '#090f1d',
          panel: '#0f172a',
          card: '#162036',
          border: '#24324d',
          accent: '#0ea5e9',
        },
      },
      boxShadow: {
        glow: '0 0 24px rgba(14, 165, 233, 0.25)',
      },
    },
  },
  plugins: [],
};
