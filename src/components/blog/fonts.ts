import { Instrument_Sans } from "next/font/google";

const sans = Instrument_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-blog-sans",
  display: "swap",
});

export const blogFonts = sans.variable;
