/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Roboto', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        brand: {
          DEFAULT: '#18324B',
          hover: '#12263A',
          muted: '#426B8A',
          tint: '#EFF4F8',
        },
        surface: {
          bg: '#F7F8FA',
          card: '#FFFFFF',
          border: '#DFE3E8',
          subtle: '#F1F3F6',
        },
        ink: {
          primary: '#263238',
          secondary: '#52606D',
          muted: '#737D89',
        },
        status: {
          critical: '#B42318',
          'critical-bg': '#FEF3F2',
          'critical-border': '#F4C7C3',
          warning: '#9A5B13',
          'warning-bg': '#FFF8EB',
          'warning-border': '#F0D5A8',
          normal: '#1E6B45',
          'normal-bg': '#F0F8F4',
          'normal-border': '#BBD9C9',
        },
      },
    },
  },
  plugins: [],
}
