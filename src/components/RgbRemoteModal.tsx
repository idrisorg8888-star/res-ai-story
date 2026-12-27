import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import { Sliders, Sparkles, X } from 'lucide-react-native';
import { type RgbChannels, useAppTheme } from './ThemeContext';

const WHEEL_COLORS: Array<{ label: string; rgb: RgbChannels; hex: string }> = [
  { label: 'Red', rgb: { r: 239, g: 68, b: 68 }, hex: '#EF4444' },
  { label: 'Orange', rgb: { r: 249, g: 115, b: 22 }, hex: '#F97316' },
  { label: 'Amber', rgb: { r: 245, g: 158, b: 11 }, hex: '#F59E0B' },
  { label: 'Lime', rgb: { r: 132, g: 204, b: 22 }, hex: '#84CC16' },
  { label: 'Emerald', rgb: { r: 16, g: 185, b: 129 }, hex: '#10B981' },
  { label: 'Teal', rgb: { r: 20, g: 184, b: 166 }, hex: '#14B8A6' },
  { label: 'Cyan', rgb: { r: 56, g: 189, b: 248 }, hex: '#38BDF8' },
  { label: 'Blue', rgb: { r: 59, g: 130, b: 246 }, hex: '#3B82F6' },
  { label: 'Indigo', rgb: { r: 99, g: 102, b: 241 }, hex: '#6366F1' },
  { label: 'Purple', rgb: { r: 168, g: 85, b: 247 }, hex: '#A855F7' },
  { label: 'Pink', rgb: { r: 236, g: 72, b: 153 }, hex: '#EC4899' },
  { label: 'Rose', rgb: { r: 244, g: 63, b: 94 }, hex: '#F43F5E' },
];

interface RgbChannelSliderProps {
  label: string;
  value: number;
  barColor: string;
  textColor: string;
  trackBg: string;
  onChange: (val: number) => void;
}

function RgbChannelSlider({
  label,
  value,
  barColor,
  textColor,
  trackBg,
  onChange,
}: RgbChannelSliderProps) {
  const [trackWidth, setTrackWidth] = useState(180);

  const updateFromTouch = (locationX: number) => {
    if (trackWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    onChange(Math.round(ratio * 255));
  };

  const pct = Math.max(0, Math.min(100, (value / 255) * 100));

  return (
    <View style={styles.sliderRow}>
      <Text style={[styles.channelLabel, { color: barColor }]}>{label}</Text>

      <TouchableOpacity
        style={[styles.stepBtn, { backgroundColor: trackBg }]}
        onPress={() => onChange(Math.max(0, value - 12))}
      >
        <Text style={[styles.stepText, { color: textColor }]}>-</Text>
      </TouchableOpacity>

      <View
        style={[styles.track, { backgroundColor: trackBg }]}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => updateFromTouch(e.nativeEvent.locationX)}
        onResponderMove={(e) => updateFromTouch(e.nativeEvent.locationX)}
      >
        <View style={[styles.trackFill, { width: `${pct}%`, backgroundColor: barColor }]} />
        <View
          style={[
            styles.thumb,
            {
              left: `${pct}%`,
              borderColor: barColor,
            },
          ]}
        />
      </View>

      <TouchableOpacity
        style={[styles.stepBtn, { backgroundColor: trackBg }]}
        onPress={() => onChange(Math.min(255, value + 12))}
      >
        <Text style={[styles.stepText, { color: textColor }]}>+</Text>
      </TouchableOpacity>

      <Text style={[styles.valReadout, { color: textColor }]}>{value}</Text>
    </View>
  );
}

export function RgbRemoteModal() {
  const {
    palette,
    isRgbActive,
    rgbColorMode,
    customRgb,
    customHex,
    rgbSpeedMs,
    isRemoteOpen,
    toggleRgb,
    setRgbColorMode,
    setCustomRgb,
    setRgbSpeedMs,
    setRemoteOpen,
  } = useAppTheme();

  if (!isRemoteOpen) return null;

  const isLight = palette.mode === 'light';
  const glassBg = isLight ? 'rgba(255, 255, 255, 0.80)' : 'rgba(11, 17, 36, 0.78)';
  const trackBg = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.10)';
  const wheelRadius = 56;
  const centerOffset = 72;

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <View
        style={[
          styles.glassPanel,
          {
            backgroundColor: glassBg,
            borderColor: isRgbActive ? customHex : palette.border,
          },
          Platform.OS === 'web' &&
            ({
              backdropFilter: 'blur(18px) saturate(150%)',
              WebkitBackdropFilter: 'blur(18px) saturate(150%)',
              boxShadow: `0 12px 38px rgba(0, 0, 0, 0.45), 0 0 22px rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, 0.35)`,
            } as unknown as ViewStyle),
        ]}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <Sparkles color={customHex} size={16} />
            <Text style={[styles.title, { color: palette.text }]}>RGB Remote Control</Text>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity
              style={[
                styles.powerPill,
                {
                  backgroundColor: isRgbActive ? customHex : trackBg,
                },
              ]}
              onPress={toggleRgb}
            >
              <Text
                style={[
                  styles.powerText,
                  { color: isRgbActive ? '#FFFFFF' : palette.textMuted },
                ]}
              >
                {isRgbActive ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: trackBg }]}
              onPress={() => setRemoteOpen(false)}
            >
              <X color={palette.text} size={15} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Color Wheel (12-hue ring) + Live Center Preview */}
        <View style={styles.wheelSection}>
          <View style={styles.wheelContainer}>
            {WHEEL_COLORS.map((swatch, idx) => {
              const angleRad = (idx / WHEEL_COLORS.length) * Math.PI * 2 - Math.PI / 2;
              const x = centerOffset + Math.cos(angleRad) * wheelRadius - 14;
              const y = centerOffset + Math.sin(angleRad) * wheelRadius - 14;
              const isSelected = rgbColorMode === 'custom' && customHex === swatch.hex;
              return (
                <TouchableOpacity
                  key={swatch.hex}
                  style={[
                    styles.wheelDot,
                    {
                      left: x,
                      top: y,
                      backgroundColor: swatch.rgb
                        ? `rgb(${swatch.rgb.r}, ${swatch.rgb.g}, ${swatch.rgb.b})`
                        : swatch.hex,
                      borderColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.28)',
                      borderWidth: isSelected ? 2.5 : 1,
                    },
                  ]}
                  onPress={() => setCustomRgb(swatch.rgb)}
                />
              );
            })}

            <View
              style={[
                styles.wheelCenterOrb,
                {
                  backgroundColor:
                    rgbColorMode === 'custom' ? customHex : 'rgba(168, 85, 247, 0.85)',
                  borderColor: 'rgba(255,255,255,0.45)',
                },
              ]}
            >
              <Text style={styles.orbHex}>
                {rgbColorMode === 'custom' ? customHex : '360°'}
              </Text>
            </View>
          </View>

          {/* Mode + Speed quick controls beside wheel */}
          <View style={styles.sideControls}>
            <Text style={[styles.subTitle, { color: palette.textMuted }]}>របៀបពន្លឺ</Text>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    rgbColorMode === 'rainbow' ? palette.accent : trackBg,
                },
              ]}
              onPress={() => {
                setRgbColorMode('rainbow');
                if (!isRgbActive) toggleRgb();
              }}
            >
              <Text
                style={[
                  styles.modeText,
                  { color: rgbColorMode === 'rainbow' ? '#FFFFFF' : palette.text },
                ]}
              >
                Rainbow 360°
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    rgbColorMode === 'custom' ? customHex : trackBg,
                },
              ]}
              onPress={() => setCustomRgb(customRgb)}
            >
              <Text
                style={[
                  styles.modeText,
                  { color: rgbColorMode === 'custom' ? '#FFFFFF' : palette.text },
                ]}
              >
                Custom RGB
              </Text>
            </TouchableOpacity>

            <Text style={[styles.subTitle, { color: palette.textMuted, marginTop: 4 }]}>
              ល្បឿនចលនា
            </Text>
            <View style={styles.speedRow}>
              {[
                { label: 'លឿន', ms: 4000 },
                { label: 'រលូន', ms: 9000 },
                { label: 'យឺត', ms: 14000 },
              ].map((s) => (
                <TouchableOpacity
                  key={s.ms}
                  style={[
                    styles.speedChip,
                    {
                      backgroundColor: rgbSpeedMs === s.ms ? palette.accent : trackBg,
                    },
                  ]}
                  onPress={() => setRgbSpeedMs(s.ms)}
                >
                  <Text
                    style={[
                      styles.speedChipText,
                      { color: rgbSpeedMs === s.ms ? '#FFFFFF' : palette.text },
                    ]}
                  >
                    {s.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {/* R / G / B Interactive Sliders */}
        <View style={styles.slidersBox}>
          <RgbChannelSlider
            label="R"
            value={customRgb.r}
            barColor="#EF4444"
            textColor={palette.text}
            trackBg={trackBg}
            onChange={(r) => setCustomRgb({ ...customRgb, r })}
          />
          <RgbChannelSlider
            label="G"
            value={customRgb.g}
            barColor="#10B981"
            textColor={palette.text}
            trackBg={trackBg}
            onChange={(g) => setCustomRgb({ ...customRgb, g })}
          />
          <RgbChannelSlider
            label="B"
            value={customRgb.b}
            barColor="#38BDF8"
            textColor={palette.text}
            trackBg={trackBg}
            onChange={(b) => setCustomRgb({ ...customRgb, b })}
          />
        </View>
      </View>
    </View>
  );
}

export function RgbRemoteToggleFab() {
  const { palette, isRgbActive, rgbColorMode, customRgb, customHex, isRemoteOpen, toggleRemote } =
    useAppTheme();
  const isLight = palette.mode === 'light';
  const activeColor = isRgbActive && rgbColorMode === 'custom' ? customHex : palette.accent;
  const neonGlow =
    isRgbActive && rgbColorMode === 'custom'
      ? `rgba(${customRgb.r}, ${customRgb.g}, ${customRgb.b}, 0.5)`
      : 'rgba(168, 85, 247, 0.48)';

  return (
    <TouchableOpacity
      style={[
        styles.fab,
        {
          backgroundColor: isLight
            ? 'rgba(255, 255, 255, 0.72)'
            : 'rgba(15, 23, 42, 0.68)',
          borderColor: isRgbActive ? activeColor : palette.accent,
        },
        Platform.OS === 'web'
          ? ({
              backdropFilter: 'blur(14px) saturate(150%)',
              WebkitBackdropFilter: 'blur(14px) saturate(150%)',
              boxShadow: isRgbActive
                ? `0 0 18px ${neonGlow}, 0 6px 20px rgba(0,0,0,0.35)`
                : '0 6px 18px rgba(0,0,0,0.28)',
            } as unknown as ViewStyle)
          : {
              shadowColor: isRgbActive ? activeColor : palette.accent,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: isRgbActive ? 0.68 : 0.35,
              shadowRadius: isRgbActive ? 14 : 8,
              elevation: 8,
            },
      ]}
      onPress={toggleRemote}
    >
      <Sliders color={activeColor} size={16} />
      <Text style={[styles.fabText, { color: palette.text }]}>
        {isRemoteOpen ? 'បិទ Remote' : 'RGB Remote'}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 66,
    zIndex: 50,
    alignItems: 'flex-end',
  },
  glassPanel: {
    width: '100%',
    maxWidth: 390,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 14, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  powerPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  powerText: { fontSize: 11, fontWeight: '700' },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  wheelContainer: {
    width: 144,
    height: 144,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelDot: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 999,
  },
  wheelCenterOrb: {
    width: 62,
    height: 62,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbHex: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  sideControls: {
    flex: 1,
    gap: 6,
  },
  subTitle: { fontSize: 11, fontWeight: '600' },
  modeBtn: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeText: { fontSize: 12, fontWeight: '700' },
  speedRow: { flexDirection: 'row', gap: 4 },
  speedChip: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 7,
    alignItems: 'center',
  },
  speedChipText: { fontSize: 11, fontWeight: '600' },
  slidersBox: { gap: 8 },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  channelLabel: { width: 16, fontSize: 13, fontWeight: '800' },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 14, fontWeight: '700' },
  track: {
    flex: 1,
    height: 12,
    borderRadius: 999,
    position: 'relative',
    justifyContent: 'center',
  },
  trackFill: {
    height: '100%',
    borderRadius: 999,
  },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
  },
  valReadout: {
    width: 30,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  fab: {
    position: 'absolute',
    right: 14,
    bottom: 16,
    zIndex: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  fabText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
