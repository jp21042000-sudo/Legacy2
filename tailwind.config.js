/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        legacy: {
          bg: "#080b12",
          panel: "#111722",
          blue: "#55a8ff",
          gold: "#edbd62",
          red: "#f0696f",
          green: "#55d6a1"
        }
      }
    }
  },
  plugins: []
};
