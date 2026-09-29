/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        party: {
          dark: '#0a0118',
          card: '#150a2e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Poppins', 'Inter', 'sans-serif'],
      },
      backgroundImage: {
        'party-gradient': 'linear-gradient(135deg, #a855f7 0%, #ec4899 50%, #3b82f6 100%)',
      },
    },
  },
  plugins: [],
}