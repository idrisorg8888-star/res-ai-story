import React, { useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { GripHorizontal, Settings, X } from 'lucide-react-native';
import { useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface FloatingSettingsModalProps {
  visible: boolean;
  keepBgm: boolean;
  removeVocals?: boolean;
  bgmVolume: number;
  blurStrength?: number;
  enableVoiceContext?: boolean;
  enableLipSync?: boolean;
  preserveAudio?: boolean;
  contextSummary?: string;
  onClose: () => void;
  onToggleKeepBgm: (val: boolean) => void;
  onToggleRemoveVocals?: (val: boolean) => void;
  onChangeBgmVolume: (nextVol: number) => void;
  onChangeBlurStrength?: (nextBlur: number) => void;
  onToggleVoiceContext?: (val: boolean) => void;
  onToggleLipSync?: (val: boolean) => void;
  onTogglePreserveAudio?: (val: boolean) => void;
}

const BGM_PRESETS = [0.15, 0.3, 0.5, 0.8] as const;
const BLUR_PRESETS = [6, 14, 22, 30] as const;

export function FloatingSettingsModal({
  visible,
  keepBgm,
  removeVocals = true,
  bgmVolume,
  blurStrength = 14,
  enableVoiceContext = true,
  enableLipSync = true,
  preserveAudio = true,
  contextSummary,
  onClose,
  onToggleKeepBgm,
  onToggleRemoveVocals,
  onChangeBgmVolume,
  onChangeBlurStrength,
  onToggleVoiceContext,
  onToggleLipSync,
  onTogglePreserveAudio,
}: FloatingSettingsModalProps) {
  const { palette } = useAppTheme();
  const secText = palette.mode === 'light' ? '#0F172A' : '#E2E8F0';

  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const offsetRef = useRef({ x: 0, y: 0 });

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({ x: offsetRef.current.x, y: offsetRef.current.y });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_evt, gesture) => {
        offsetRef.current = {
          x: offsetRef.current.x + gesture.dx,
          y: offsetRef.current.y + gesture.dy,
        };
        pan.flattenOffset();
      },
    })
  ).current;

  if (!visible) return null;

  return (
    <View style={localStyles.overlayRoot} pointerEvents="box-none">
      <Animated.View
        style={[
          localStyles.floatingCard,
          {
            backgroundColor: palette.surface,
            borderColor: '#38BDF8',
            transform: pan.getTranslateTransform(),
          },
        ]}
      >
        <View
          {...panResponder.panHandlers}
          style={[localStyles.dragHeader, { borderBottomColor: palette.border }]}
        >
          <View style={localStyles.titleGroup}>
            <GripHorizontal color="#38BDF8" size={16} />
            <Settings color="#38BDF8" size={15} />
            <Text style={[localStyles.titleText, { color: palette.text }]}>
              Settings (អូសផ្លាស់ទីបាន)
            </Text>
          </View>
          <TouchableOpacity
            style={[localStyles.closeBtn, { backgroundColor: palette.secondaryBtn }]}
            onPress={onClose}
          >
            <X color={secText} size={14} />
          </TouchableOpacity>
        </View>

        <View style={localStyles.body}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: palette.text }]}>
                រក្សាភ្លេង Background (BGM)
              </Text>
              <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                បើកដើម្បីរក្សាភ្លេងដើម ឬបិទដើម្បីយកតែសំឡេងខ្មែរសុទ្ធ
              </Text>
            </View>
            <Switch value={keepBgm} onValueChange={onToggleKeepBgm} />
          </View>

          {keepBgm && onToggleRemoveVocals && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.text }]}>
                  បិទសំឡេងនិយាយចិនចេញ (Vocal Removal)
                </Text>
                <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                  កាត់បំបាត់សំឡេងចិននិយាយដើម ហើយរក្សាទុកតែភ្លេង Background
                </Text>
              </View>
              <Switch value={removeVocals} onValueChange={onToggleRemoveVocals} />
            </View>
          )}

          {onToggleVoiceContext && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.text }]}>
                  Voice & Context Detection (AI Speaker ID)
                </Text>
                <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                  {contextSummary || 'កំណត់សម្គាល់សំឡេងតួអង្គ ភេទ និងបរិបទសន្ទនាដោយស្វ័យប្រវត្តិ'}
                </Text>
              </View>
              <Switch value={enableVoiceContext} onValueChange={onToggleVoiceContext} />
            </View>
          )}

          {onToggleLipSync && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.text }]}>
                  Lip-Sync & Speech Synchronization
                </Text>
                <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                  តម្រឹមចលនាបបូរមាត់ និងពេលវេលាសន្ទនាឱ្យស៊ីគ្នាគ្រប់ល្បឿននិយាយ
                </Text>
              </View>
              <Switch value={enableLipSync} onValueChange={onToggleLipSync} />
            </View>
          )}

          {onTogglePreserveAudio && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.text }]}>
                  Audio Stream Preservation (48kHz / Anti-Clip)
                </Text>
                <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                  ការពារការដាច់សំឡេង និងរក្សាគុណភាពច្បាស់ 256kbps AAC ពេលនិយាយលឿន
                </Text>
              </View>
              <Switch value={preserveAudio} onValueChange={onTogglePreserveAudio} />
            </View>
          )}

          {keepBgm && (
            <View style={{ gap: 6 }}>
              <View style={styles.volRow}>
                <Text style={[styles.label, { color: palette.text }]}>
                  កម្រិតសំឡេង Background៖ {Math.round(bgmVolume * 100)}%
                </Text>
                <View style={styles.volBtns}>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                    onPress={() =>
                      onChangeBgmVolume(Math.max(0.05, Number((bgmVolume - 0.05).toFixed(2))))
                    }
                  >
                    <Text style={[styles.btnText, { color: secText }]}>-</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                    onPress={() =>
                      onChangeBgmVolume(Math.min(1.0, Number((bgmVolume + 0.05).toFixed(2))))
                    }
                  >
                    <Text style={[styles.btnText, { color: secText }]}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={[localStyles.presetRow, { backgroundColor: palette.surfaceAlt }]}>
                {BGM_PRESETS.map((preset) => {
                  const active = Math.abs(bgmVolume - preset) < 0.03;
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[
                        localStyles.presetPill,
                        active && { backgroundColor: palette.accent },
                      ]}
                      onPress={() => onChangeBgmVolume(preset)}
                    >
                      <Text
                        style={[
                          localStyles.presetText,
                          { color: active ? '#FFFFFF' : palette.textMuted },
                        ]}
                      >
                        {Math.round(preset * 100)}%
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {onChangeBlurStrength && (
            <View style={{ gap: 6 }}>
              <View style={styles.volRow}>
                <Text style={[styles.label, { color: palette.text }]}>
                  កម្រិតភាពព្រិល Add Blur៖ {blurStrength}
                </Text>
                <View style={styles.volBtns}>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                    onPress={() => onChangeBlurStrength(Math.max(2, blurStrength - 2))}
                  >
                    <Text style={[styles.btnText, { color: secText }]}>-</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                    onPress={() => onChangeBlurStrength(Math.min(35, blurStrength + 2))}
                  >
                    <Text style={[styles.btnText, { color: secText }]}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={[localStyles.presetRow, { backgroundColor: palette.surfaceAlt }]}>
                {BLUR_PRESETS.map((preset) => {
                  const active = Math.abs(blurStrength - preset) <= 2;
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[
                        localStyles.presetPill,
                        active && { backgroundColor: palette.accent },
                      ]}
                      onPress={() => onChangeBlurStrength(preset)}
                    >
                      <Text
                        style={[
                          localStyles.presetText,
                          { color: active ? '#FFFFFF' : palette.textMuted },
                        ]}
                      >
                        {preset}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

const localStyles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    elevation: 20,
    padding: 14,
  },
  floatingCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    borderWidth: 1.2,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 22,
  },
  dragHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  titleText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  presetPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  presetText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
