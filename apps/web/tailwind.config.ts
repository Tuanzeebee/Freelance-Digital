import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#6C4DFF",
          50: "#F3F0FF",
          100: "#E7E0FF",
          500: "#6C4DFF",
          600: "#5A3DFF",
          700: "#4C2FE8"
        },
        secondary: {
          DEFAULT: "#8B7CFF",
          500: "#8B7CFF",
          600: "#725EFF"
        },
        "bg-dark": "#050816",
        "bg-light": "#F8F8FD",
        surface: "#FFFFFF",
        "surface-2": "#FAFAFC",
        success: "#19C37D",
        warning: "#FFB020",
        error: "#EF4444",
        "text-primary": "#080B22",
        "text-secondary": "#5B6078",
        "text-hint": "#A9AEC3",
        "text-on-dark": "#FFFFFF",
        "text-on-dark-sub": "#B8C0E0",
        border: "#E5E7EB",
        divider: "#F0F1F5",
        "match-high": "#19C37D",
        "match-mid": "#6C4DFF",
        "match-low": "#FFB020"
      },
      fontFamily: {
        sans: ["Inter", "SF Pro Display", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "Courier New", "monospace"]
      },
      fontSize: {
        display: ["32px", { lineHeight: "1.2", fontWeight: "800", letterSpacing: "-0.5px" }],
        "heading-xl": ["28px", { lineHeight: "1.3", fontWeight: "700", letterSpacing: "-0.3px" }],
        "heading-lg": ["22px", { lineHeight: "1.3", fontWeight: "700", letterSpacing: "-0.2px" }],
        "heading-md": ["18px", { lineHeight: "1.4", fontWeight: "700" }],
        "heading-sm": ["16px", { lineHeight: "1.4", fontWeight: "600" }],
        "body-lg": ["16px", { lineHeight: "1.6", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "1.5", fontWeight: "400" }],
        "body-sm": ["12px", { lineHeight: "1.4", fontWeight: "400" }],
        "label-lg": ["14px", { lineHeight: "1.4", fontWeight: "600" }],
        "label-md": ["13px", { lineHeight: "1.4", fontWeight: "600" }],
        "label-sm": ["11px", { lineHeight: "1.4", fontWeight: "600", letterSpacing: "0.2px" }],
        price: ["16px", { lineHeight: "1.4", fontWeight: "700" }],
        "price-lg": ["20px", { lineHeight: "1.3", fontWeight: "800" }],
        "price-xl": ["28px", { lineHeight: "1.2", fontWeight: "800" }]
      },
      borderRadius: {
        xs: "6px",
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        "2xl": "24px",
        pill: "9999px"
      },
      boxShadow: {
        card: "0 4px 12px rgba(16, 20, 38, 0.06)",
        "card-hover": "0 6px 20px rgba(108, 77, 255, 0.12)",
        button: "0 10px 22px rgba(108, 77, 255, 0.32)",
        "nft-glow": "0 0 30px 5px rgba(139, 124, 255, 0.50)",
        dropdown: "0 8px 24px rgba(16, 20, 38, 0.10)",
        modal: "0 16px 48px rgba(16, 20, 38, 0.16)"
      },
      backgroundImage: {
        "gradient-primary": "linear-gradient(135deg, #6C4DFF 0%, #8B7CFF 100%)",
        "gradient-primary-h": "linear-gradient(90deg, #6C4DFF 0%, #8B7CFF 100%)",
        "gradient-dark": "linear-gradient(135deg, #050816 0%, #070B1F 48%, #120B3D 100%)",
        "gradient-card": "linear-gradient(135deg, #6C4DFF 0%, #8B7CFF 100%)",
        "gradient-nft": "linear-gradient(135deg, #6C4DFF 0%, #36216F 100%)"
      },
      spacing: {
        "4.5": "18px",
        "18": "72px",
        "22": "88px"
      },
      transitionDuration: {
        DEFAULT: "150ms",
        normal: "250ms",
        slow: "400ms"
      }
    }
  },
  plugins: []
};

export default config;
