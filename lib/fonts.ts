import {
  Azeret_Mono,
  Fredoka,
  Londrina_Solid,
  Radio_Canada,
  Rubik,
} from "next/font/google";

export const rubik = Rubik({
  subsets: ["latin"],
  variable: "--font-rubik-family",
});

export const londrina = Londrina_Solid({
  subsets: ["latin"],
  weight: ["400", "900"],
  variable: "--font-londrina",
});

// Beaver Games: Fredoka for titles and body, Azeret Mono for buttons, labels and numbers.
export const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
});

export const azeret = Azeret_Mono({
  subsets: ["latin"],
  variable: "--font-azeret",
});

/** Judges and timekeepers only, so other pages never preload it. */
export const radioCanada = Radio_Canada({
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  variable: "--font-radio-canada",
  preload: false,
});
