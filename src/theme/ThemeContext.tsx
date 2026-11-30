import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform, useColorScheme, type TextStyle } from "react-native";
import { getStorageItem, setStorageItem } from "../lib/storage";
import { type ThemeMode } from "./schemes";
import { warmWorkshopTheme, type WarmWorkshopTheme } from "./tokens";

export const THEME_MODE_STORAGE_KEY = "boxwise.themeMode";

export const FONT_FAMILIES = {
  contentRegular: "Play_400Regular",
  contentBold: "Play_700Bold",
  titleSemiBold: "SpaceGrotesk_600SemiBold",
  titleBold: "SpaceGrotesk_700Bold",
} as const;

export const RADII = {
  card: 12,
  boxTile: 10,
  button: 8,
  input: 8,
  pill: 999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const CONTROL_HEIGHT = {
  desktop: 40,
  touch: 44,
} as const;

export const TYPOGRAPHY: Record<
  "display" | "roomHeading" | "sectionSubhead" | "bodyPrimary" | "bodySecondary" | "serialBadge" | "microCaption",
  TextStyle
> = {
  display: {
    fontFamily: FONT_FAMILIES.titleBold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  roomHeading: {
    fontFamily: FONT_FAMILIES.titleSemiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.44,
  },
  sectionSubhead: {
    fontFamily: FONT_FAMILIES.contentBold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0,
  },
  bodyPrimary: {
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: 0,
  },
  bodySecondary: {
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 13,
    lineHeight: 19,
    letterSpacing: 0,
  },
  serialBadge: {
    fontFamily: FONT_FAMILIES.contentBold,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 0,
    fontVariant: ["tabular-nums"],
  },
  microCaption: {
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.22,
  },
};

export type WorkshopPalette =
  | WarmWorkshopTheme["light"]
  | WarmWorkshopTheme["dark"];

export interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  palette: WorkshopPalette;
  focusColor: string;
  theme: WarmWorkshopTheme;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function syncWebDocumentTheme(mode: ThemeMode, palette: WorkshopPalette, focusColor: string) {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return;
  }

  document.documentElement.setAttribute("data-theme", mode);
  document.documentElement.style.colorScheme = mode;
  document.body.style.backgroundColor = palette.canvas;
  document.body.style.color = palette.textPrimary;
  document.body.style.margin = "0";
  document.body.style.fontFamily = `'${FONT_FAMILIES.contentRegular}', 'Play', sans-serif`;

  const styleId = "boxwise-theme-vars";
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    :root {
      --boxwise-canvas: ${palette.canvas};
      --boxwise-surface: ${palette.surface};
      --boxwise-border: ${palette.border};
      --boxwise-focus: ${focusColor};
    }
    html, body, #root {
      min-height: 100%;
      background-color: ${palette.canvas};
      color: ${palette.textPrimary};
    }
    button:focus-visible,
    a:focus-visible,
    input:focus-visible,
    [role="button"]:focus-visible,
    [tabindex]:focus-visible {
      outline: 2px solid ${focusColor} !important;
      outline-offset: 2px !important;
    }
  `;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(systemScheme === "dark" ? "dark" : "light");

  useEffect(() => {
    let active = true;
    void getStorageItem(THEME_MODE_STORAGE_KEY).then((stored) => {
      if (!active) return;
      if (stored === "light" || stored === "dark") {
        setModeState(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void setStorageItem(THEME_MODE_STORAGE_KEY, next);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === "light" ? "dark" : "light";
      void setStorageItem(THEME_MODE_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const palette = mode === "dark" ? warmWorkshopTheme.dark : warmWorkshopTheme.light;
  const focusColor = mode === "dark" ? warmWorkshopTheme.dark.accent : warmWorkshopTheme.light.accent;

  useEffect(() => {
    syncWebDocumentTheme(mode, palette, focusColor);
  }, [mode, palette, focusColor]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === "dark",
      palette,
      focusColor,
      theme: warmWorkshopTheme,
      setMode,
      toggleMode,
    }),
    [mode, palette, focusColor, setMode, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside a ThemeProvider");
  }
  return ctx;
}
