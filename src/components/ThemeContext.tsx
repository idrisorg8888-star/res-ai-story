import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

export type AppThemeMode = 'dark' | 'light' | 'indigo' | 'rgb';
export type RgbColorMode = 'rainbow' | 'custom';

export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

export interface ThemePalette {
  mode: AppThemeMode;
  label: string;
  swatchColor: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  secondaryBtn: string;
  statusBarStyle: 'light' | 'dark';
}

export const THEME_PALETTES: Record<AppThemeMode, ThemePalette> = {
  dark: {
    mode: 'dark',
    label: 'Dark',
    swatchColor: '#0F172A',
    bg: '#070B14',
    surface: '#0F172A',
    surfaceAlt: '#020617',
    border: '#1E293B',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#2563EB',
    secondaryBtn: '#1E293B',
    statusBarStyle: 'light',
  },
  light: {
    mode: 'light',
    label: 'Light',
    swatchColor: '#F8FAFC',
    bg: '#EEF2F7',
    surface: '#FFFFFF',
    surfaceAlt: '#F8FAFC',
    border: '#CBD5E1',
    text: '#0F172A',
    textMuted: '#475569',
    accent: '#2563EB',
    secondaryBtn: '#E2E8F0',
    statusBarStyle: 'dark',
  },
  indigo: {
    mode: 'indigo',
    label: 'Indigo',
    swatchColor: '#4F46E5',
    bg: '#090724',
    surface: '#14113D',
    surfaceAlt: '#0B0928',
    border: '#3730A3',
    text: '#EEF2FF',
    textMuted: '#A5B4FC',
    accent: '#6366F1',
    secondaryBtn: '#1E1B4B',
    statusBarStyle: 'light',
  },
  rgb: {
    mode: 'rgb',
    label: 'RGB',
    swatchColor: '#EC4899',
    bg: '#050816',
    surface: '#0B1124',
    surfaceAlt: '#040712',
    border: '#38BDF8',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#A855F7',
    secondaryBtn: '#1E293B',
    statusBarStyle: 'light',
  },
};

export function rgbToHex({ r, g, b }: RgbChannels): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  );
}

const RGB_WEB_STYLE_ID = 'res-rgb-border-glow-css';
const RGB_WEB_CSS = `
@property --res-rgb-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}

@keyframes resRgbBorderSpin {
  0% {
    --res-rgb-angle: 0deg;
  }
  100% {
    --res-rgb-angle: 360deg;
  }
}

.res-rgb-glow-card {
  position: relative;
  border: 2px solid transparent !important;
  background-image:
    linear-gradient(var(--res-card-bg, #0b1124), var(--res-card-bg, #0b1124)),
    conic-gradient(
      from var(--res-rgb-angle),
      rgba(244, 63, 94, 0.85),
      rgba(251, 146, 60, 0.85),
      rgba(250, 204, 21, 0.85),
      rgba(52, 211, 153, 0.85),
      rgba(56, 189, 248, 0.85),
      rgba(168, 85, 247, 0.85),
      rgba(236, 72, 153, 0.85),
      rgba(244, 63, 94, 0.85)
    ) !important;
  background-origin: border-box !important;
  background-clip: padding-box, border-box !important;
  animation: resRgbBorderSpin var(--res-rgb-dur, 9s) linear infinite;
}

.res-rgb-glow-card::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 18px;
  background: conic-gradient(
    from var(--res-rgb-angle),
    rgba(244, 63, 94, 0.3),
    rgba(251, 146, 60, 0.28),
    rgba(250, 204, 21, 0.26),
    rgba(52, 211, 153, 0.28),
    rgba(56, 189, 248, 0.32),
    rgba(168, 85, 247, 0.32),
    rgba(236, 72, 153, 0.3),
    rgba(244, 63, 94, 0.3)
  );
  filter: blur(18px);
  opacity: 0.55;
  animation: resRgbBorderSpin var(--res-rgb-dur, 9s) linear infinite;
  pointer-events: none;
  z-index: -1;
}

.res-rgb-custom-card {
  position: relative;
  border: 2px solid transparent !important;
  background-image:
    linear-gradient(var(--res-card-bg, #0b1124), var(--res-card-bg, #0b1124)),
    conic-gradient(
      from var(--res-rgb-angle),
      var(--res-custom-rgb, #38bdf8),
      var(--res-custom-soft, rgba(56, 189, 248, 0.45)),
      var(--res-custom-rgb, #38bdf8)
    ) !important;
  background-origin: border-box !important;
  background-clip: padding-box, border-box !important;
  animation: resRgbBorderSpin var(--res-rgb-dur, 9s) linear infinite;
}

.res-rgb-custom-card::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 18px;
  background: var(--res-custom-soft, rgba(56, 189, 248, 0.35));
  filter: blur(18px);
  opacity: 0.6;
  pointer-events: none;
  z-index: -1;
}

.res-rgb-glow-btn {
  position: relative;
  border: 1.5px solid transparent !important;
  background-image:
    linear-gradient(var(--res-btn-bg, rgba(15, 23, 42, 0.65)), var(--res-btn-bg, rgba(15, 23, 42, 0.65))),
    conic-gradient(
      from var(--res-rgb-angle),
      rgba(244, 63, 94, 0.9),
      rgba(251, 146, 60, 0.9),
      rgba(250, 204, 21, 0.9),
      rgba(52, 211, 153, 0.9),
      rgba(56, 189, 248, 0.9),
      rgba(168, 85, 247, 0.9),
      rgba(244, 63, 94, 0.9)
    ) !important;
  background-origin: border-box !important;
  background-clip: padding-box, border-box !important;
  backdrop-filter: blur(12px) saturate(145%);
  -webkit-backdrop-filter: blur(12px) saturate(145%);
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.32), 0 0 22px rgba(168, 85, 247, 0.22);
  animation: resRgbBorderSpin var(--res-rgb-dur, 9s) linear infinite;
}

.res-rgb-custom-btn {
  position: relative;
  border: 1.5px solid transparent !important;
  background-image:
    linear-gradient(var(--res-btn-bg, rgba(15, 23, 42, 0.65)), var(--res-btn-bg, rgba(15, 23, 42, 0.65))),
    conic-gradient(
      from var(--res-rgb-angle),
      var(--res-custom-rgb, #38bdf8),
      var(--res-custom-soft, rgba(56, 189, 248, 0.45)),
      var(--res-custom-rgb, #38bdf8)
    ) !important;
  background-origin: border-box !important;
  background-clip: padding-box, border-box !important;
  backdrop-filter: blur(12px) saturate(145%);
  -webkit-backdrop-filter: blur(12px) saturate(145%);
  box-shadow: 0 0 16px var(--res-custom-soft, rgba(56, 189, 248, 0.45));
  animation: resRgbBorderSpin var(--res-rgb-dur, 9s) linear infinite;
}
`;

interface ThemeContextValue {
  themeMode: AppThemeMode;
  palette: ThemePalette;
  rgbEnabled: boolean;
  isRgbActive: boolean;
  rgbColorMode: RgbColorMode;
  customRgb: RgbChannels;
  customHex: string;
  rgbSpeedMs: number;
  isRemoteOpen: boolean;
  setThemeMode: (mode: AppThemeMode) => void;
  toggleRgb: () => void;
  setRgbColorMode: (mode: RgbColorMode) => void;
  setCustomRgb: (channels: RgbChannels) => void;
  setRgbSpeedMs: (ms: number) => void;
  setRemoteOpen: (open: boolean) => void;
  toggleRemote: () => void;
  rgbColorAnim: Animated.AnimatedInterpolation<string>;
  rgbGlowAnim: Animated.AnimatedInterpolation<string>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<AppThemeMode>('dark');
  const [rgbEnabled, setRgbEnabled] = useState<boolean>(false);
  const [rgbColorMode, setRgbColorMode] = useState<RgbColorMode>('rainbow');
  const [customRgb, setCustomRgbState] = useState<RgbChannels>({ r: 56, g: 189, b: 248 });
  const [rgbSpeedMs, setRgbSpeedMs] = useState<number>(9000);
  const [isRemoteOpen, setRemoteOpen] = useState<boolean>(false);

  const animVal = useRef(new Animated.Value(0)).current;
  const isRgbActive = themeMode === 'rgb' || rgbEnabled;
  const customHex = useMemo(() => rgbToHex(customRgb), [customRgb]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const doc = (globalThis as unknown as {
      document?: {
        getElementById: (id: string) => unknown;
        head?: { appendChild: (el: unknown) => void };
        createElement: (tag: string) => { id: string; textContent: string };
      };
    }).document;
    if (!doc?.head || doc.getElementById(RGB_WEB_STYLE_ID)) return;
    const styleEl = doc.createElement('style');
    styleEl.id = RGB_WEB_STYLE_ID;
    styleEl.textContent = RGB_WEB_CSS;
    doc.head.appendChild(styleEl);
  }, []);

  useEffect(() => {
    if (!isRgbActive) {
      animVal.stopAnimation();
      animVal.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.timing(animVal, {
        toValue: 1,
        duration: rgbSpeedMs,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isRgbActive, rgbSpeedMs, animVal]);

  const setThemeMode = (mode: AppThemeMode) => {
    setThemeModeState(mode);
    if (mode === 'rgb') {
      setRgbEnabled(true);
    }
  };

  const toggleRgb = () => {
    setRgbEnabled((prev) => {
      const next = !prev;
      if (!next && themeMode === 'rgb') {
        setThemeModeState('dark');
      }
      return next;
    });
  };

  const setCustomRgb = (channels: RgbChannels) => {
    setCustomRgbState({
      r: Math.max(0, Math.min(255, Math.round(channels.r))),
      g: Math.max(0, Math.min(255, Math.round(channels.g))),
      b: Math.max(0, Math.min(255, Math.round(channels.b))),
    });
    setRgbColorMode('custom');
    setRgbEnabled(true);
  };

  const rgbColorAnim = useMemo(
    () =>
      animVal.interpolate({
        inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
        outputRange: ['#EF4444', '#F59E0B', '#10B981', '#38BDF8', '#A855F7', '#EF4444'],
      }),
    [animVal]
  );

  const rgbGlowAnim = useMemo(
    () =>
      animVal.interpolate({
        inputRange: [0, 0.25, 0.5, 0.75, 1],
        outputRange: ['#F43F5E', '#FBBF24', '#34D399', '#38BDF8', '#F43F5E'],
      }),
    [animVal]
  );

  const effectivePalette = useMemo<ThemePalette>(() => {
    const base = THEME_PALETTES[themeMode];
    if (isRgbActive && rgbColorMode === 'custom') {
      return {
        ...base,
        accent: customHex,
      };
    }
    return base;
  }, [themeMode, isRgbActive, rgbColorMode, customHex]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      palette: effectivePalette,
      rgbEnabled,
      isRgbActive,
      rgbColorMode,
      customRgb,
      customHex,
      rgbSpeedMs,
      isRemoteOpen,
      setThemeMode,
      toggleRgb,
      setRgbColorMode,
      setCustomRgb,
      setRgbSpeedMs,
      setRemoteOpen,
      toggleRemote: () => setRemoteOpen((p) => !p),
      rgbColorAnim,
      rgbGlowAnim,
    }),
    [
      themeMode,
      effectivePalette,
      rgbEnabled,
      isRgbActive,
      rgbColorMode,
      customRgb,
      customHex,
      rgbSpeedMs,
      isRemoteOpen,
      rgbColorAnim,
      rgbGlowAnim,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function RgbGlowCard({
  children,
  style,
  webProps,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  webProps?: Record<string, unknown>;
}) {
  const {
    palette,
    isRgbActive,
    rgbColorMode,
    customRgb,
    customHex,
    rgbSpeedMs,
    rgbColorAnim,
    rgbGlowAnim,
  } = useAppTheme();

  const isCustomColor = isRgbActive && rgbColorMode === 'custom';
  const customSoft = `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, 0.42)`;

  const extraWebProps =
    Platform.OS === 'web'
      ? ({
          ...(webProps ?? {}),
          ...(isRgbActive
            ? {
                className: isCustomColor ? 'res-rgb-custom-card' : 'res-rgb-glow-card',
              }
            : {}),
        } as Record<string, unknown>)
      : webProps ?? {};

  const cardSurface =
    palette.mode === 'light'
      ? 'rgba(255, 255, 255, 0.78)'
      : palette.mode === 'indigo'
        ? 'rgba(20, 17, 61, 0.66)'
        : 'rgba(10, 15, 30, 0.66)';

  return (
    <Animated.View
      style={[
        cardStyles.card,
        {
          backgroundColor: cardSurface,
          borderColor: isRgbActive
            ? isCustomColor
              ? customHex
              : rgbColorAnim
            : palette.border,
        },
        isRgbActive &&
          Platform.OS === 'web' &&
          ({
            '--res-card-bg': cardSurface,
            '--res-rgb-dur': `${(rgbSpeedMs / 1000).toFixed(1)}s`,
            '--res-custom-rgb': customHex,
            '--res-custom-soft': customSoft,
          } as unknown as ViewStyle),
        isRgbActive &&
          Platform.OS !== 'web' && {
            shadowColor: isCustomColor ? customHex : rgbGlowAnim,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.48,
            shadowRadius: 18,
            elevation: 10,
          },
        style,
      ]}
      {...extraWebProps}
    >
      {children}
    </Animated.View>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    position: 'relative',
  },
});
