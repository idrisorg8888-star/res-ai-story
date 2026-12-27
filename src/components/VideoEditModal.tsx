import React from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FlipHorizontal, ImagePlus, Sliders, Sparkles, Trash2, X } from 'lucide-react-native';
import type { VideoFilterPreset, VideoOverlaySpec } from '@resaistory/core';
import { useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface VideoEditModalProps {
  visible: boolean;
  flipHorizontal: boolean;
  videoFilter: VideoFilterPreset;
  logoOverlay: VideoOverlaySpec | null;
  onClose: () => void;
  onToggleFlip: (val: boolean) => void;
  onChangeFilter: (preset: VideoFilterPreset) => void;
  onPickLogoImage: () => void;
  onUpdateLogo: (patch: Partial<VideoOverlaySpec>) => void;
  onClearLogo: () => void;
}

const FILTER_OPTIONS: Array<{ id: VideoFilterPreset; label: string }> = [
  { id: 'none', label: 'ដើម' },
  { id: 'vivid', label: 'ភ្លឺច្បាស់' },
  { id: 'warm', label: 'កក់ក្តៅ' },
  { id: 'cool', label: 'ត្រជាក់' },
  { id: 'bw', label: 'ស-ខ្មៅ' },
  { id: 'cinema', label: 'ភាពយន្ត' },
];

const LOGO_POSITIONS: Array<{ label: string; xPct: number; yPct: number }> = [
  { label: 'លើ-ឆ្វេង', xPct: 0.04, yPct: 0.04 },
  { label: 'លើ-ស្ដាំ', xPct: 0.70, yPct: 0.04 },
  { label: 'ក្រោម-ឆ្វេង', xPct: 0.04, yPct: 0.78 },
  { label: 'ក្រោម-ស្ដាំ', xPct: 0.70, yPct: 0.78 },
];

export function VideoEditModal({
  visible,
  flipHorizontal,
  videoFilter,
  logoOverlay,
  onClose,
  onToggleFlip,
  onChangeFilter,
  onPickLogoImage,
  onUpdateLogo,
  onClearLogo,
}: VideoEditModalProps) {
  const { palette } = useAppTheme();
  const secText = palette.mode === 'light' ? '#0F172A' : '#E2E8F0';
  const scalePct = logoOverlay?.scalePct ?? 0.24;

  if (!visible) return null;

  return (
    <View style={localStyles.overlayRoot}>
      <View
        style={[
          localStyles.card,
          { backgroundColor: palette.surface, borderColor: '#38BDF8' },
        ]}
      >
        <View style={[localStyles.header, { borderBottomColor: palette.border }]}>
          <View style={localStyles.titleGroup}>
            <Sliders color="#38BDF8" size={16} />
            <Text style={[localStyles.titleText, { color: palette.text }]}>
              Edit Video (ត្រលប់ • Logo & Sponsor • Filters)
            </Text>
          </View>
          <TouchableOpacity
            style={[localStyles.closeBtn, { backgroundColor: palette.secondaryBtn }]}
            onPress={onClose}
          >
            <X color={secText} size={14} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={localStyles.body} keyboardShouldPersistTaps="handled">
          {/* Flip Left / Right */}
          <View style={styles.switchRow}>
            <View style={localStyles.flexCol}>
              <View style={localStyles.titleGroup}>
                <FlipHorizontal color="#A855F7" size={15} />
                <Text style={[styles.label, { color: palette.text }]}>
                  ត្រលប់វីដេអូ ឆ្វេង / ស្ដាំ (Mirror Flip)
                </Text>
              </View>
              <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                បង្វិលផ្ទាំងវីដេអូឆ្លុះឆ្វេងស្ដាំទាំង Preview និង Export
              </Text>
            </View>
            <Switch value={flipHorizontal} onValueChange={onToggleFlip} />
          </View>

          {/* Video Filters */}
          <View style={localStyles.section}>
            <View style={localStyles.titleGroup}>
              <Sparkles color="#38BDF8" size={15} />
              <Text style={[styles.label, { color: palette.text }]}>
                Video Filters (ពណ៌វីដេអូ)
              </Text>
            </View>
            <View style={localStyles.pillWrap}>
              {FILTER_OPTIONS.map((f) => {
                const active = videoFilter === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    style={[
                      localStyles.pill,
                      {
                        backgroundColor: active ? palette.accent : palette.surfaceAlt,
                        borderColor: active ? '#38BDF8' : palette.border,
                      },
                    ]}
                    onPress={() => onChangeFilter(f.id)}
                  >
                    <Text
                      style={[
                        localStyles.pillText,
                        { color: active ? '#FFFFFF' : palette.textMuted },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Add Logo & Sponsor */}
          <View style={localStyles.section}>
            <Text style={[styles.label, { color: palette.text }]}>
              Add Logo & Sponsor
            </Text>
            <View style={localStyles.rowGap}>
              <TouchableOpacity
                style={[localStyles.actionBtn, { backgroundColor: palette.accent }]}
                onPress={onPickLogoImage}
              >
                <ImagePlus color="#FFF" size={15} />
                <Text style={localStyles.actionBtnText}>
                  {logoOverlay?.imagePath ? 'ប្តូររូប Logo' : 'ជ្រើសរូប Logo'}
                </Text>
              </TouchableOpacity>

              {(logoOverlay?.imagePath || logoOverlay?.sponsorText) && (
                <TouchableOpacity
                  style={[localStyles.actionBtn, { backgroundColor: 'rgba(185, 28, 28, 0.85)' }]}
                  onPress={onClearLogo}
                >
                  <Trash2 color="#FFF" size={15} />
                  <Text style={localStyles.actionBtnText}>លុប Logo</Text>
                </TouchableOpacity>
              )}
            </View>

            {!!logoOverlay?.imagePath && (
              <View style={localStyles.logoPreviewRow}>
                <Image source={{ uri: logoOverlay.imagePath }} style={localStyles.logoThumb} />
                <Text style={[styles.subLabel, { color: palette.textMuted, flex: 1 }]}>
                  រូប Logo ត្រៀមរួចរាល់ (បង្ហាញលើវីដេអូ & Export)
                </Text>
              </View>
            )}

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceAlt,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
              placeholder="វាយអក្សរ Sponsor (ឧ. Sponsored by ...)"
              placeholderTextColor={palette.textMuted}
              value={logoOverlay?.sponsorText ?? ''}
              onChangeText={(text) => onUpdateLogo({ sponsorText: text })}
            />

            {(logoOverlay?.imagePath || logoOverlay?.sponsorText) && (
              <>
                <View style={localStyles.pillWrap}>
                  {LOGO_POSITIONS.map((pos) => {
                    const active =
                      Math.abs((logoOverlay?.xPct ?? 0) - pos.xPct) < 0.08 &&
                      Math.abs((logoOverlay?.yPct ?? 0) - pos.yPct) < 0.08;
                    return (
                      <TouchableOpacity
                        key={pos.label}
                        style={[
                          localStyles.pill,
                          {
                            backgroundColor: active ? palette.accent : palette.surfaceAlt,
                            borderColor: active ? '#38BDF8' : palette.border,
                          },
                        ]}
                        onPress={() => onUpdateLogo({ xPct: pos.xPct, yPct: pos.yPct })}
                      >
                        <Text
                          style={[
                            localStyles.pillText,
                            { color: active ? '#FFFFFF' : palette.textMuted },
                          ]}
                        >
                          {pos.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.volRow}>
                  <Text style={[styles.label, { color: palette.text }]}>
                    ទំហំ Logo៖ {Math.round(scalePct * 100)}%
                  </Text>
                  <View style={styles.volBtns}>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                      onPress={() =>
                        onUpdateLogo({
                          scalePct: Math.max(0.1, Number((scalePct - 0.04).toFixed(2))),
                        })
                      }
                    >
                      <Text style={[styles.btnText, { color: secText }]}>-</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: palette.secondaryBtn }]}
                      onPress={() =>
                        onUpdateLogo({
                          scalePct: Math.min(0.45, Number((scalePct + 0.04).toFixed(2))),
                        })
                      }
                    >
                      <Text style={[styles.btnText, { color: secText }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </View>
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
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    elevation: 25,
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '85%',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
  },
  header: {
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
    gap: 6,
    flexShrink: 1,
  },
  titleText: {
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 12,
  },
  flexCol: {
    flex: 1,
    paddingRight: 8,
  },
  section: {
    gap: 8,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  logoPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoThumb: {
    width: 42,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
});
