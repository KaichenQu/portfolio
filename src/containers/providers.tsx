"use client";

import React from "react";
import ActiveSectionContextProvider from "./active-section";
import { Analytics } from "@vercel/analytics/react";
import { MotionConfig } from "framer-motion";
import { Toaster } from "react-hot-toast";
import { useReducedMotion } from "@/lib/useReducedMotion";
import ThemeContextProvider from "./theme-context";

type ProvidersProps = {
  children: React.ReactNode;
};

export default function Providers({ children }: ProvidersProps) {
  // "user" alone drops movement but still fades; skipping makes entrances instant.
  const skipAnimations = useReducedMotion();

  return (
    <MotionConfig reducedMotion="user" skipAnimations={skipAnimations}>
      <ThemeContextProvider>
        <ActiveSectionContextProvider>
          <Analytics />
          <Toaster />
          {children}
        </ActiveSectionContextProvider>
      </ThemeContextProvider>
    </MotionConfig>
  );
}
