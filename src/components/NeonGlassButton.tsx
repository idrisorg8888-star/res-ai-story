import React, { useId, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Platform,
  type StyleProp,
  StyleSheet,
  TouchableOpacity,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useAppTheme } from './ThemeContext';

export type NeonButtonVariant = 'primary' | 'secondary' | 'accent' | 'success';

interface NeonGlassButtonProps {
  children: React.ReactNode;
  variant?: NeonButtonVariant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function NeonGlassButton({
  children,
  variant = 'primary',
  disabled = false,
  style,
  onPress,
}: NeonGlassButtonProps) {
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

  const [size, setSize] = useState({ width: 0, height: 0 });
  const uid = useId().replace(/:/g, '');

  const isLight = palette.mode === 'light';
  const isCustomRgb = isRgbActive && rgbColorMode === 'custom';

  const gradientColors = (() => {
    if (variant === 'success') {
      return { start: '#22D3EE', mid: '#10B981', end: '#34D399' };
    }
    if (variant === 'secondary') {
      return {
        start: isLight ? 'rgba(56, 189, 248, 0.55)' : 'rgba(56, 189, 248, 0.65)',
        mid: isLight ? 'rgba(148, 163, 184, 0.45)' : 'rgba(148, 163, 184, 0.35)',
        end: isLight ? 'rgba(192, 132, 252, 0.55)' : 'rgba(217, 70, 239, 0.65)',
      };
    }
    // Primary & Accent: signature cyan-to-violet-to-magenta neon glass rim
    return { start: '#38BDF8', mid: '#818CF8', end: '#E879F9' };
  })();

  const glassFill = (() => {
    if (isRgbActive && isCustomRgb) {
      return `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, 0.28)`;
    }
    if (isLight) {
      if (variant === 'secondary') return 'rgba(255, 255, 255, 0.72)';
      if (variant === 'success') return 'rgba(5, 150, 105, 0.82)';
      return 'rgba(15, 23, 42, 0.82)';
    }
    if (variant === 'secondary') return 'rgba(15, 23, 42, 0.62)';
    if (variant === 'success') return 'rgba(6, 40, 35, 0.78)';
    return 'rgba(10, 14, 30, 0.78)';
  })();

  const neonGlowColor =
    isRgbActive && isCustomRgb
      ? customHex
      : variant === 'success'
        ? '#10B981'
        : variant === 'accent'
          ? '#E879F9'
          : '#38BDF8';

  const customSoft = `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, 0.48)`;

  const webProps =
    Platform.OS === 'web' && isRgbActive
      ? ({
          className: isCustomRgb ? 'res-rgb-custom-btn' : 'res-rgb-glow-btn',
        } as Record<string, unknown>)
      : {};

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1) {
      setSize({ width, height });
    }
  };

  const radius = 16;
  const strokeGradId = `neon-stroke-${uid}`;
  const sheenGradId = `glass-sheen-${uid}`;
  const innerRimGradId = `inner-rim-${uid}`;

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[
        styles.shell,
        {
          backgroundColor: glassFill,
          borderColor: isRgbActive
            ? isCustomRgb
              ? customHex
              : rgbColorAnim
            : 'transparent',
          borderWidth: isRgbActive ? 1.5 : 0,
        },
        Platform.OS === 'web'
          ? ({
              backdropFilter: 'blur(14px) saturate(160%)',
              WebkitBackdropFilter: 'blur(14px) saturate(160%)',
              boxShadow: isRgbActive
                ? undefined
                : variant === 'secondary'
                  ? '0 0 12px rgba(56, 189, 248, 0.16), 0 0 16px rgba(217, 70, 239, 0.12)'
                  : `0 0 14px ${hexToRgba(neonGlowColor, 0.42)}, 0 0 22px rgba(232, 121, 249, 0.24)`,
              '--res-btn-bg': glassFill,
              '--res-rgb-dur': `${(rgbSpeedMs / 1000).toFixed(1)}s`,
              '--res-custom-rgb': customHex,
              '--res-custom-soft': customSoft,
            } as unknown as ViewStyle)
          : {
              shadowColor: isRgbActive && !isCustomRgb ? rgbGlowAnim : neonGlowColor,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: isRgbActive ? 0.65 : variant === 'secondary' ? 0.25 : 0.55,
              shadowRadius: isRgbActive ? 14 : 11,
              elevation: isRgbActive ? 8 : 6,
            },
        disabled && styles.disabled,
        style,
      ]}
      {...webProps}
    >
      {size.width > 0 && size.height > 0 && (
        <Svg
          width={size.width}
          height={size.height}
          style={styles.svgOverlay}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={gradientColors.start} />
              <Stop offset="50%" stopColor={gradientColors.mid} />
              <Stop offset="100%" stopColor={gradientColors.end} />
            </LinearGradient>
            <LinearGradient id={sheenGradId} x1="0%" y1="0%" x2="75%" y2="85%">
              <Stop offset="0%" stopColor="#38BDF8" stopOpacity={variant === 'secondary' ? 0.16 : 0.28} />
              <Stop offset="35%" stopColor="#FFFFFF" stopOpacity={0.08} />
              <Stop offset="70%" stopColor="#E879F9" stopOpacity={0.05} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={innerRimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#E0F2FE" stopOpacity={0.65} />
              <Stop offset="45%" stopColor="#FFFFFF" stopOpacity={0.12} />
              <Stop offset="100%" stopColor="#F0ABFC" stopOpacity={0.35} />
            </LinearGradient>
          </Defs>

          {/* Glossy diagonal glass sheen */}
          <Rect
            x={1}
            y={1}
            width={Math.max(0, size.width - 2)}
            height={Math.max(0, size.height - 2)}
            rx={radius - 1}
            ry={radius - 1}
            fill={`url(#${sheenGradId})`}
          />

          {/* Inner specular bevel highlight */}
          <Rect
            x={2.25}
            y={2.25}
            width={Math.max(0, size.width - 4.5)}
            height={Math.max(0, size.height - 4.5)}
            rx={radius - 2}
            ry={radius - 2}
            fill="none"
            stroke={`url(#${innerRimGradId})`}
            strokeWidth={1}
          />

          {/* Outer neon gradient border (when RGB remote is off) */}
          {!isRgbActive && (
            <Rect
              x={1}
              y={1}
              width={Math.max(0, size.width - 2)}
              height={Math.max(0, size.height - 2)}
              rx={radius - 1}
              ry={radius - 1}
              fill="none"
              stroke={`url(#${strokeGradId})`}
              strokeWidth={1.8}
            />
          )}
        </Svg>
      )}

      <TouchableOpacity
        style={styles.touch}
        activeOpacity={0.76}
        disabled={disabled}
        onPress={onPress}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    borderRadius: 16,
    minHeight: 46,
    justifyContent: 'center',
    overflow: 'visible',
  },
  svgOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: 16,
  },
  touch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  disabled: {
    opacity: 0.5,
  },
});
