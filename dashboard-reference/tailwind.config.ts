import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { canvas:"#FAFAFB", surface:"#FFFFFF", border:"#E5E7EB", subtle:"#F3F4F6",
      ink:"#111827", muted:"#6B7280", nav:"#374151", primary:"#4F46E5", accentSoft:"#EEF2FF",
      accentText:"#3730A3", link:"#4338CA", success:{soft:"#DCFCE7",ink:"#166534"},
      warning:{soft:"#FEF3C7",ink:"#92400E",number:"#B45309"}, danger:{soft:"#FEE2E2",ink:"#991B1B"},
      code:{surface:"#0F172A",ink:"#E2E8F0",comment:"#94A3B8",string:"#86EFAC",value:"#FCD34D",button:"#1E293B",border:"#334155"} },
    fontFamily:{sans:["Inter","system-ui","sans-serif"],mono:["JetBrains Mono","monospace"]},
    borderRadius:{card:"12px",control:"10px",nav:"8px"}
  } }
} satisfies Config;
