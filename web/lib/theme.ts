/**
 * CozyStudy theme color palette – warm and cozy.
 * Exact palette: Rust Brown, Spicy Orange, Carrot Orange, Soft Peach, Tea Green.
 * CSS variables are defined in app/globals.css and mapped in @theme.
 */

export const themeColors = {
  /** Rust Brown #813405 – primary actions, buttons */
  rustBrown: "#813405",
  rustBrownLight: "#9e4206",
  rustBrownDark: "#5c2604",
  /** Spicy Orange #d45113 – secondary actions, accents */
  spicyOrange: "#d45113",
  /** Carrot Orange #f9a03f – highlights, gradients */
  carrotOrange: "#f9a03f",
  /** Soft Peach #f8dda4 – card backgrounds, light areas */
  softPeach: "#f8dda4",
  softPeachLight: "#fcefd4",
  /** Tea Green #ddf9c1 – success, timers */
  teaGreen: "#ddf9c1",
  teaGreenDark: "#b8e89a",
} as const;

/** Tailwind class names for the palette (match globals.css) */
export const paletteClasses = {
  rustBrown: "text-[#813405] bg-[#813405] border-[#813405]",
  spicyOrange: "text-[#d45113] bg-[#d45113] border-[#d45113]",
  carrotOrange: "text-[#f9a03f] bg-[#f9a03f] border-[#f9a03f]",
  softPeach: "text-[#f8dda4] bg-[#f8dda4] border-[#f8dda4]",
  teaGreen: "text-[#ddf9c1] bg-[#ddf9c1] border-[#ddf9c1]",
} as const;
