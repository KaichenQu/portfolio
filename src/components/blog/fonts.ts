import { Instrument_Sans, Source_Serif_4 } from "next/font/google";

const serif = Source_Serif_4({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-blog-serif",
  display: "swap",
});

const sans = Instrument_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-blog-sans",
  display: "swap",
});

export const blogFonts = `${serif.variable} ${sans.variable}`;
