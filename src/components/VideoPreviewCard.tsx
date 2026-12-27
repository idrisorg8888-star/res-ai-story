import React, { useRef, useState } from 'react';
import {
  Animated,
  Image,
  type LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Download, Film, PackageCheck, Share2, Upload, X } from 'lucide-react-native';
import type { VideoFilterPreset, VideoOverlaySpec } from '@resaistory/core';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

export interface PreviewBlurRegion {
  id: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

interface VideoPreviewCardProps {
  hasVideo: boolean;
  hasDubbed: boolean;
  previewMode: 'original' | 'dubbed';
  isTranscoding?: boolean;
  transcodeStage?: string;
  transcodeProgress?: number;
  activeSubtitleText?: string | null;
  activeSubtitleSpeaker?: string | null;
  showSubtitles?: boolean;
  blurRegions?: PreviewBlurRegion[];
  blurStrength?: number;
  flipHorizontal?: boolean;
  videoFilter?: VideoFilterPreset;
  logoOverlay?: VideoOverlaySpec | null;
  onUpdateBlurRegion?: (id: string, patch: Partial<Omit<PreviewBlurRegion, 'id'>>) => void;
  onRemoveBlurRegion?: (id: string) => void;
  onBlurDragActiveChange?: (active: boolean) => void;
  onChangePreviewMode: (mode: 'original' | 'dubbed') => void;
  onSaveToPhotos: () => void;
  onShareVideo: () => void;
  onCopyAndDownloadPackage: () => void;
  onPickFromPhotos: () => void;
  onPickFromFiles: () => void;
  onDropWebFiles?: (files: ArrayLike<{ name: string; type?: string; size?: number; text?: () => Promise<string> }>) => void;
  renderVideoPlayer: () => React.ReactNode;
}

function DraggableBlurBox({
  region,
  index,
  blurStrength = 14,
  containerSize,
  onUpdate,
  onRemove,
  onDragActiveChange,
}: {
  region: PreviewBlurRegion;
  index: number;
  blurStrength?: number;
  containerSize: { width: number; height: number };
  onUpdate?: (id: string, patch: Partial<Omit<PreviewBlurRegion, 'id'>>) => void;
  onRemove?: (id: string) => void;
  onDragActiveChange?: (active: boolean) => void;
}) {
  const startRef = useRef({ xPct: region.xPct, yPct: region.yPct, wPct: region.wPct, hPct: region.hPct });
  const latestRef = useRef({ region, containerSize, onUpdate, onDragActiveChange });
  latestRef.current = { region, containerSize, onUpdate, onDragActiveChange };

  const moveResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const r = latestRef.current.region;
        startRef.current = { xPct: r.xPct, yPct: r.yPct, wPct: r.wPct, hPct: r.hPct };
        latestRef.current.onDragActiveChange?.(true);
      },
      onPanResponderMove: (_evt, g) => {
        const { containerSize: cs, region: r, onUpdate: upd } = latestRef.current;
        if (!upd || cs.width <= 0 || cs.height <= 0) return;
        const nextX = Math.max(0, Math.min(1 - r.wPct, startRef.current.xPct + g.dx / cs.width));
        const nextY = Math.max(0, Math.min(1 - r.hPct, startRef.current.yPct + g.dy / cs.height));
        upd(r.id, { xPct: nextX, yPct: nextY });
      },
      onPanResponderRelease: () => latestRef.current.onDragActiveChange?.(false),
      onPanResponderTerminate: () => latestRef.current.onDragActiveChange?.(false),
    })
  ).current;

  const resizeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const r = latestRef.current.region;
        startRef.current = { xPct: r.xPct, yPct: r.yPct, wPct: r.wPct, hPct: r.hPct };
        latestRef.current.onDragActiveChange?.(true);
      },
      onPanResponderMove: (_evt, g) => {
        const { containerSize: cs, region: r, onUpdate: upd } = latestRef.current;
        if (!upd || cs.width <= 0 || cs.height <= 0) return;
        const nextW = Math.max(0.12, Math.min(1 - r.xPct, startRef.current.wPct + g.dx / cs.width));
        const nextH = Math.max(0.06, Math.min(1 - r.yPct, startRef.current.hPct + g.dy / cs.height));
        upd(r.id, { wPct: nextW, hPct: nextH });
      },
      onPanResponderRelease: () => latestRef.current.onDragActiveChange?.(false),
      onPanResponderTerminate: () => latestRef.current.onDragActiveChange?.(false),
    })
  ).current;

  const boxAlpha = Math.min(0.85, 0.35 + (blurStrength / 35) * 0.5).toFixed(2);

  return (
    <View
      {...moveResponder.panHandlers}
      style={[
        localStyles.blurBox,
        {
          left: `${region.xPct * 100}%`,
          top: `${region.yPct * 100}%`,
          width: `${region.wPct * 100}%`,
          height: `${region.hPct * 100}%`,
          backgroundColor: `rgba(15, 23, 42, ${boxAlpha})`,
        },
      ]}
    >
      <Text style={localStyles.blurLabel}>
        Blur #{index + 1} ({blurStrength})
      </Text>
      {onRemove && (
        <TouchableOpacity
          style={localStyles.blurDeleteBtn}
          onPress={() => onRemove(region.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <X color="#FFF" size={11} />
        </TouchableOpacity>
      )}
      <View {...resizeResponder.panHandlers} style={localStyles.blurResizeHandle}>
        <Text style={localStyles.blurResizeText}>↘</Text>
      </View>
    </View>
  );
}

export function VideoPreviewCard({
  hasVideo,
  hasDubbed,
  previewMode,
  isTranscoding,
  transcodeStage,
  transcodeProgress = 0,
  activeSubtitleText,
  activeSubtitleSpeaker,
  showSubtitles = true,
  blurRegions = [],
  blurStrength = 14,
  flipHorizontal = false,
  videoFilter = 'none',
  logoOverlay = null,
  onUpdateBlurRegion,
  onRemoveBlurRegion,
  onBlurDragActiveChange,
  onChangePreviewMode,
  onSaveToPhotos,
  onShareVideo,
  onCopyAndDownloadPackage,
  onPickFromPhotos,
  onPickFromFiles,
  onDropWebFiles,
  renderVideoPlayer,
}: VideoPreviewCardProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [playerBoxSize, setPlayerBoxSize] = useState({ width: 0, height: 0 });
  const { palette, isRgbActive, rgbColorAnim } = useAppTheme();

  const handlePlayerLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setPlayerBoxSize({ width, height });
    }
  };

  const webDropProps =
    Platform.OS === 'web'
      ? ({
          onDragOver: (e: { preventDefault?: () => void }) => {
            e.preventDefault?.();
            setIsDragging(true);
          },
          onDragLeave: (e: { preventDefault?: () => void }) => {
            e.preventDefault?.();
            setIsDragging(false);
          },
          onDrop: (e: {
            preventDefault?: () => void;
            stopPropagation?: () => void;
            dataTransfer?: { files?: ArrayLike<{ name: string; type?: string; size?: number; text?: () => Promise<string> }> };
          }) => {
            e.preventDefault?.();
            e.stopPropagation?.();
            setIsDragging(false);
            if (e.dataTransfer?.files && onDropWebFiles) {
              onDropWebFiles(e.dataTransfer.files);
            }
          },
        } as Record<string, unknown>)
      : {};

  const secondaryTextColor = palette.mode === 'light' ? '#0F172A' : '#F8FAFC';

  return (
    <RgbGlowCard
      style={[
        localStyles.previewCard,
        !hasVideo && {
          backgroundColor:
            palette.mode === 'light'
              ? 'rgba(255, 255, 255, 0.22)'
              : 'rgba(6, 10, 22, 0.16)',
        },
        isDragging && localStyles.cardDragging,
      ]}
      webProps={webDropProps}
    >
      {hasVideo ? (
        <>
          <Animated.View
            onLayout={handlePlayerLayout}
            style={[
              localStyles.playerWrap,
              isRgbActive && { borderWidth: 1.5, borderColor: rgbColorAnim },
            ]}
          >
            <View
              style={[
                { width: '100%', height: '100%' },
                flipHorizontal && { transform: [{ scaleX: -1 }] },
              ]}
            >
              {renderVideoPlayer()}
            </View>
            {videoFilter !== 'none' && (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  videoFilter === 'vivid' && { backgroundColor: 'rgba(56, 189, 248, 0.06)' },
                  videoFilter === 'warm' && { backgroundColor: 'rgba(245, 158, 11, 0.12)' },
                  videoFilter === 'cool' && { backgroundColor: 'rgba(59, 130, 246, 0.14)' },
                  videoFilter === 'bw' && { backgroundColor: 'rgba(148, 163, 184, 0.25)' },
                  videoFilter === 'cinema' && { backgroundColor: 'rgba(15, 23, 42, 0.18)' },
                ]}
              />
            )}
            {(logoOverlay?.imagePath || logoOverlay?.sponsorText) && (
              <View
                pointerEvents="none"
                style={[
                  localStyles.logoOverlayWrap,
                  {
                    left: `${(logoOverlay?.xPct ?? 0.04) * 100}%`,
                    top: `${(logoOverlay?.yPct ?? 0.04) * 100}%`,
                    width: `${(logoOverlay?.scalePct ?? 0.24) * 100}%`,
                  },
                ]}
              >
                {!!logoOverlay?.imagePath && (
                  <Image
                    source={{ uri: logoOverlay.imagePath }}
                    style={localStyles.logoOverlayImg}
                    resizeMode="contain"
                  />
                )}
                {!!logoOverlay?.sponsorText && (
                  <Text style={localStyles.sponsorText} numberOfLines={1}>
                    {logoOverlay.sponsorText}
                  </Text>
                )}
              </View>
            )}
            {blurRegions.map((region, idx) => (
              <DraggableBlurBox
                key={region.id}
                region={region}
                index={idx}
                blurStrength={blurStrength}
                containerSize={playerBoxSize}
                onUpdate={onUpdateBlurRegion}
                onRemove={onRemoveBlurRegion}
                onDragActiveChange={onBlurDragActiveChange}
              />
            ))}
            {showSubtitles && !!activeSubtitleText && (
              <View style={localStyles.subtitleOverlay} pointerEvents="none">
                {!!activeSubtitleSpeaker && (
                  <Text style={localStyles.subtitleSpeaker}>{activeSubtitleSpeaker}</Text>
                )}
                <Text style={localStyles.subtitleText}>{activeSubtitleText}</Text>
              </View>
            )}
          </Animated.View>

          <View style={localStyles.previewBar}>
            <View style={[styles.segmentRow, { backgroundColor: palette.surfaceAlt }]}>
              <TouchableOpacity
                style={[
                  styles.segBtn,
                  previewMode === 'original' && { backgroundColor: palette.accent },
                ]}
                onPress={() => onChangePreviewMode('original')}
              >
                <Text
                  style={[
                    styles.segText,
                    { color: previewMode === 'original' ? '#FFFFFF' : palette.textMuted },
                  ]}
                >
                  វីដេអូដើម
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.segBtn,
                  previewMode === 'dubbed' && { backgroundColor: palette.accent },
                  !hasDubbed && styles.disabledBtn,
                ]}
                disabled={!hasDubbed}
                onPress={() => onChangePreviewMode('dubbed')}
              >
                <Text
                  style={[
                    styles.segText,
                    { color: previewMode === 'dubbed' ? '#FFFFFF' : palette.textMuted },
                  ]}
                >
                  សម្រាយរួច
                </Text>
              </TouchableOpacity>
            </View>

            <View style={localStyles.actionIcons}>
              <TouchableOpacity
                style={[localStyles.iconBtn, { backgroundColor: palette.secondaryBtn }]}
                onPress={onSaveToPhotos}
              >
                <Download color={secondaryTextColor} size={18} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[localStyles.iconBtn, { backgroundColor: palette.secondaryBtn }]}
                onPress={onShareVideo}
              >
                <Share2 color={secondaryTextColor} size={18} />
              </TouchableOpacity>
            </View>
          </View>
        </>
      ) : (
        <View
          onLayout={handlePlayerLayout}
          style={[
            localStyles.emptyPreview,
            {
              backgroundColor:
                palette.mode === 'light'
                  ? 'rgba(255, 255, 255, 0.14)'
                  : 'rgba(4, 8, 20, 0.14)',
              borderColor: 'rgba(56, 189, 248, 0.42)',
            },
            isDragging && localStyles.emptyDragging,
          ]}
        >
          {blurRegions.map((region, idx) => (
            <DraggableBlurBox
              key={region.id}
              region={region}
              index={idx}
              containerSize={playerBoxSize}
              onUpdate={onUpdateBlurRegion}
              onRemove={onRemoveBlurRegion}
              onDragActiveChange={onBlurDragActiveChange}
            />
          ))}
          <Film color="#38BDF8" size={38} />
          <Text style={[localStyles.emptyTitle, { color: palette.text }]}>
            Drop Zone — ទម្លាក់វីដេអូ ឬ File .SRT នៅទីនេះ
          </Text>
          <Text style={[localStyles.emptyText, { color: palette.textMuted }]}>
            ប្រព័ន្ធនឹងទាញយក និង Auto-Transcode ដោយស្វ័យប្រវត្តិ ឬជ្រើសពី Photos / Files ខាងក្រោម
          </Text>
        </View>
      )}

      {isTranscoding && (
        <View style={styles.progressBox}>
          <Text style={styles.progressText}>
            {transcodeStage || 'កំពុង Auto-Transcode...'} ({transcodeProgress}%)
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: palette.secondaryBtn }]}>
            <View style={[styles.progressFill, { width: `${transcodeProgress}%` }]} />
          </View>
        </View>
      )}

      <View style={styles.rowGap}>
        <NeonGlassButton
          variant="primary"
          onPress={Platform.OS === 'web' ? onPickFromFiles : onPickFromPhotos}
        >
          <Upload color="#FFF" size={16} />
          <Text style={styles.btnText}>Upload Video</Text>
        </NeonGlassButton>
        <NeonGlassButton variant="secondary" onPress={onCopyAndDownloadPackage}>
          <PackageCheck color="#38BDF8" size={16} />
          <Text style={[localStyles.pkgBtnText, { color: palette.text }]}>Copy SRT</Text>
        </NeonGlassButton>
      </View>
    </RgbGlowCard>
  );
}

const localStyles = StyleSheet.create({
  previewCard: {
    padding: 4,
    gap: 6,
  },
  cardDragging: {
    borderColor: '#38BDF8',
  },
  playerWrap: {
    position: 'relative',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    aspectRatio: 9 / 16,
    minHeight: 450,
    marginVertical: 0,
    borderRadius: 12,
    backgroundColor: '#020617',
    overflow: 'hidden',
  },
  subtitleOverlay: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 16,
    maxWidth: '100%',
    overflow: 'hidden',
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  subtitleSpeaker: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
    flexShrink: 1,
  },
  subtitleText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
    maxWidth: '100%',
  },
  emptyPreview: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    aspectRatio: 9 / 16,
    minHeight: 450,
    marginVertical: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  emptyDragging: {
    borderColor: '#38BDF8',
  },
  emptyTitle: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  previewBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  actionIcons: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    padding: 9,
    borderRadius: 10,
  },
  pkgBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  geminiGuideBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  geminiGuideText: {
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
    flexShrink: 1,
  },
  geminiSubText: {
    fontSize: 10.5,
    lineHeight: 15,
    flexShrink: 1,
  },
  blurBox: {
    position: 'absolute',
    zIndex: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    borderColor: '#A855F7',
    borderWidth: 1.5,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  blurLabel: {
    color: '#E9D5FF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  blurDeleteBtn: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 20,
    height: 20,
    borderRadius: 999,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  blurResizeHandle: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.78)',
    borderTopLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  blurResizeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  logoOverlayWrap: {
    position: 'absolute',
    zIndex: 18,
    alignItems: 'center',
    gap: 2,
  },
  logoOverlayImg: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 6,
  },
  sponsorText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: 'rgba(2, 6, 23, 0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
