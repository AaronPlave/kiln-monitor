/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // KilnAid-inspired color palette
        kiln: {
          50: '#f0f5fa',
          100: '#dae5f2',
          200: '#b8cde6',
          300: '#89aed4',
          400: '#5a8dbf',
          500: '#3d72a4',
          600: '#1e3a5f', // Primary dark blue
          700: '#1a3050',
          800: '#152740',
          900: '#111f33',
        },
        firing: {
          hot: '#ef4444',    // Red for high temps
          warm: '#f97316',   // Orange
          cool: '#3b82f6',   // Blue for cool
          idle: '#6b7280',   // Gray for idle
        },
        status: {
          firing: '#f59e0b',  // Amber
          complete: '#10b981', // Green
          error: '#ef4444',    // Red
          idle: '#6b7280',     // Gray
        }
      },
    },
  },
  plugins: [],
}
