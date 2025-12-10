/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        karmac: {
          red: '#E61E2A',    // El rojo del óvalo interior
          gray: '#D1D5DB',   // El gris del óvalo exterior
          dark: '#1F2937',   // Un gris oscuro para textos y fondos
          light: '#F9FAFB',  // Un blanco roto para fondos limpios
        },
      },
    },
  },
  plugins: [],
}