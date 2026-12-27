import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Captions, EyeOff, FileText, Settings, Sliders, Trash2 } from 'lucide-react-native';
import { useAppTheme } from './ThemeContext';
import { ThemeSwitcher } from './ThemeSwitcher';
import { sharedStyles as styles } from './theme';

interface AppHeaderProps {
  isSrtOpen?: boolean;
  srtCueCount?: number;
  onToggleSrtView?: () => void;
  blurCount?: number;
  onAddBlur?: () => void;
  onClearBlurs?: () => void;
  showSubtitles?: boolean;
  onToggleSubtitles?: () => void;
  hasVideoEdits?: boolean;
  onOpenEditVideo?: () => void;
  showSettings?: boolean;
  onToggleSettings?: () => void;
}

export function AppHeader({
  isSrtOpen = false,
  srtCueCount = 0,
  onToggleSrtView,
  blurCount = 0,
  onAddBlur,
  onClearBlurs,
  showSubtitles = true,
  onToggleSubtitles,
  hasVideoEdits = false,
  onOpenEditVideo,
  showSettings = false,
  onToggleSettings,
}: AppHeaderProps) {
  const { palette } = useAppTheme();

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={localStyles.brandRow}>
            <View style={localStyles.brandIdentity}>
              <Image
                source={require('../../mobile/assets/app-logo.png')}
                style={localStyles.logoImg}
              />
              <Text style={[styles.brand, localStyles.brandTitle, { color: palette.text }]} numberOfLines={1}>
                RES Ai Story Pro v1.0
              </Text>
            </View>
            <View style={localStyles.rightCluster}>
              <ThemeSwitcher />
              {onToggleSettings && (
                <TouchableOpacity
                  style={[
                    localStyles.settingsBtn,
                    {
                      backgroundColor: showSettings ? palette.accent : palette.surface,
                      borderColor: showSettings ? '#38BDF8' : palette.border,
                    },
                  ]}
                  onPress={onToggleSettings}
                >
                  <Settings color={showSettings ? '#FFFFFF' : palette.text} size={13} />
                  <Text
                    style={[
                      localStyles.settingsBtnText,
                      { color: showSettings ? '#FFFFFF' : palette.text },
                    ]}
                  >
                    Settings
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>
            សម្រាយរឿង & បញ្ចូលសំឡេងខ្មែរ (Cross-Platform)
          </Text>
        </View>
      </View>

      {(onToggleSrtView || onAddBlur || onToggleSubtitles) && (
        <View style={localStyles.srtRow}>
          {onToggleSrtView && (
            <TouchableOpacity
              style={[
                localStyles.srtBtn,
                {
                  backgroundColor: isSrtOpen ? palette.accent : palette.surface,
                  borderColor: isSrtOpen ? '#38BDF8' : palette.border,
                },
              ]}
              onPress={onToggleSrtView}
            >
              <FileText color={isSrtOpen ? '#FFFFFF' : '#38BDF8'} size={13} />
              <Text
                style={[
                  localStyles.srtBtnText,
                  { color: isSrtOpen ? '#FFFFFF' : palette.text },
                ]}
              >
                {isSrtOpen
                  ? 'SRT • ផ្ទាំងដើម'
                  : srtCueCount > 0
                    ? `មើល SRT (${srtCueCount})`
                    : 'មើល SRT'}
              </Text>
            </TouchableOpacity>
          )}

          {onAddBlur && (
            <TouchableOpacity
              style={[
                localStyles.srtBtn,
                {
                  backgroundColor: blurCount > 0 ? 'rgba(124, 58, 237, 0.72)' : palette.surface,
                  borderColor: blurCount > 0 ? '#A855F7' : palette.border,
                },
              ]}
              onPress={onAddBlur}
            >
              <EyeOff color={blurCount > 0 ? '#FFFFFF' : '#A855F7'} size={13} />
              <Text
                style={[
                  localStyles.srtBtnText,
                  { color: blurCount > 0 ? '#FFFFFF' : palette.text },
                ]}
              >
                {blurCount > 0 ? `Add Blur (${blurCount})` : 'Add Blur'}
              </Text>
            </TouchableOpacity>
          )}

          {blurCount > 0 && onClearBlurs && (
            <TouchableOpacity
              style={[
                localStyles.srtBtn,
                {
                  backgroundColor: 'rgba(127, 29, 29, 0.65)',
                  borderColor: '#F87171',
                },
              ]}
              onPress={onClearBlurs}
            >
              <Trash2 color="#FCA5A5" size={13} />
              <Text style={[localStyles.srtBtnText, { color: '#FEE2E2' }]}>លុប Blur</Text>
            </TouchableOpacity>
          )}

          {onToggleSubtitles && (
            <TouchableOpacity
              style={[
                localStyles.srtBtn,
                {
                  backgroundColor: showSubtitles ? 'rgba(14, 116, 144, 0.72)' : palette.surface,
                  borderColor: showSubtitles ? '#22D3EE' : palette.border,
                },
              ]}
              onPress={onToggleSubtitles}
            >
              <Captions color={showSubtitles ? '#FFFFFF' : palette.textMuted} size={13} />
              <Text
                style={[
                  localStyles.srtBtnText,
                  { color: showSubtitles ? '#FFFFFF' : palette.textMuted },
                ]}
              >
                {showSubtitles ? 'Sub: បើក' : 'Sub: បិទ'}
              </Text>
            </TouchableOpacity>
          )}

          {onOpenEditVideo && (
            <TouchableOpacity
              style={[
                localStyles.srtBtn,
                {
                  backgroundColor: hasVideoEdits ? 'rgba(37, 99, 235, 0.8)' : palette.surface,
                  borderColor: hasVideoEdits ? '#38BDF8' : palette.border,
                },
              ]}
              onPress={onOpenEditVideo}
            >
              <Sliders color={hasVideoEdits ? '#FFFFFF' : '#38BDF8'} size={13} />
              <Text
                style={[
                  localStyles.srtBtnText,
                  { color: hasVideoEdits ? '#FFFFFF' : palette.text },
                ]}
              >
                Edit Video
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const localStyles = StyleSheet.create({
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  brandIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  logoImg: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  brandTitle: {
    flexShrink: 1,
    fontSize: 16,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  srtRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  srtBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  srtBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  settingsBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
