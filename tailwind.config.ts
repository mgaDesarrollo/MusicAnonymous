import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#090b12",
        panel: "#11141e",
        muted: "#8b91a3",
        lime: "#c5f467",
      },
      boxShadow: {
        glow: "0 0 32px rgba(197, 244, 103, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
