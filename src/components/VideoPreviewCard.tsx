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
import { BlurView } from 'expo-blur';
import {
  Download,
  Film,
  PackageCheck,
  Pause,
  Play,
  Share2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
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
  videoAspectRatio?: number;
  isPlaying?: boolean;
  currentTimeMs?: number;
  durationMs?: number;
  isMuted?: boolean;
  onTogglePlay?: () => void;
  onSeekToMs?: (ms: number) => void;
  onToggleMute?: () => void;
  onChangeBlurStrength?: (next: number) => void;
  onUpdateLogoOverlay?: (patch: Partial<VideoOverlaySpec>) => void;
  onClearLogoOverlay?: () => void;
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

function formatShortTime(ms: number): string {
  const sec = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function DraggableLogoBox({
  logo,
  containerSize,
  onUpdate,
  onClear,
  onDragActiveChange,
}: {
  logo: VideoOverlaySpec;
  containerSize: { width: number; height: number };
  onUpdate?: (patch: Partial<VideoOverlaySpec>) => void;
  onClear?: () => void;
  onDragActiveChange?: (active: boolean) => void;
}) {
  const startRef = useRef({ xPct: logo.xPct, yPct: logo.yPct, scalePct: logo.scalePct ?? 0.24 });
  const latestRef = useRef({ logo, containerSize, onUpdate, onDragActiveChange });
  latestRef.current = { logo, containerSize, onUpdate, onDragActiveChange };

  const moveResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const l = latestRef.current.logo;
        startRef.current = { xPct: l.xPct, yPct: l.yPct, scalePct: l.scalePct ?? 0.24 };
        latestRef.current.onDragActiveChange?.(true);
      },
      onPanResponderMove: (_evt, g) => {
        const { containerSize: cs, logo: l, onUpdate: upd } = latestRef.current;
        if (!upd || cs.width <= 0 || cs.height <= 0) return;
        const wPct = l.scalePct ?? 0.24;
        const nextX = Math.max(0, Math.min(1 - wPct, startRef.current.xPct + g.dx / cs.width));
        const nextY = Math.max(0, Math.min(0.9, startRef.current.yPct + g.dy / cs.height));
        upd({ xPct: nextX, yPct: nextY });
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
        const l = latestRef.current.logo;
        startRef.current = { xPct: l.xPct, yPct: l.yPct, scalePct: l.scalePct ?? 0.24 };
        latestRef.current.onDragActiveChange?.(true);
      },
      onPanResponderMove: (_evt, g) => {
        const { containerSize: cs, logo: l, onUpdate: upd } = latestRef.current;
        if (!upd || cs.width <= 0) return;
        const nextScale = Math.max(0.1, Math.min(0.65 - l.xPct, startRef.current.scalePct + g.dx / cs.width));
        upd({ scalePct: Number(nextScale.toFixed(3)) });
      },
      onPanResponderRelease: () => latestRef.current.onDragActiveChange?.(false),
      onPanResponderTerminate: () => latestRef.current.onDragActiveChange?.(false),
    })
  ).current;

  return (
    <View
      {...moveResponder.panHandlers}
      style={[
        localStyles.logoOverlayWrap,
        {
          left: `${logo.xPct * 100}%`,
          top: `${logo.yPct * 100}%`,
          width: `${(logo.scalePct ?? 0.24) * 100}%`,
        },
      ]}
    >
      {!!logo.imagePath && (
        <Image source={{ uri: logo.imagePath }} style={localStyles.logoOverlayImg} resizeMode="contain" />
      )}
      {!!logo.sponsorText && (
        <Text style={localStyles.sponsorText} numberOfLines={1}>
          {logo.sponsorText}
        </Text>
      )}
      {onClear && (
        <TouchableOpacity
          style={localStyles.blurDeleteBtn}
          onPress={onClear}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <X color="#FFF" size={11} />
        </TouchableOpacity>
      )}
      <View {...resizeResponder.panHandlers} style={localStyles.logoResizeHandle}>
        <Text style={localStyles.blurResizeText}>↘</Text>
      </View>
    </View>
  );
}

function DraggableBlurBox({
  region,
  index,
  blurStrength = 14,
  containerSize,
  onUpdate,
  onRemove,
  onChangeStrength,
  onDragActiveChange,
}: {
  region: PreviewBlurRegion;
  index: number;
  blurStrength?: number;
  containerSize: { width: number; height: number };
  onUpdate?: (id: string, patch: Partial<Omit<PreviewBlurRegion, 'id'>>) => void;
  onRemove?: (id: string) => void;
  onChangeStrength?: (next: number) => void;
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
        },
      ]}
    >
      <View style={localStyles.blurClipWrap} pointerEvents="none">
        <BlurView
          intensity={Math.max(15, Math.min(100, blurStrength * 3))}
          tint="light"
          experimentalBlurMethod="dimezisBlurView"
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={localStyles.blurControlRow}>
        {onChangeStrength && (
          <TouchableOpacity
            style={localStyles.blurStepBtn}
            onPress={() => onChangeStrength(Math.max(2, blurStrength - 2))}
          >
            <Text style={localStyles.blurStepText}>-</Text>
          </TouchableOpacity>
        )}
        <Text style={localStyles.blurLabel}>
          Blur #{index + 1} ({blurStrength})
        </Text>
        {onChangeStrength && (
          <TouchableOpacity
            style={localStyles.blurStepBtn}
            onPress={() => onChangeStrength(Math.min(35, blurStrength + 2))}
          >
            <Text style={localStyles.blurStepText}>+</Text>
          </TouchableOpacity>
        )}
      </View>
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
  videoAspectRatio = 9 / 16,
  isPlaying = false,
  currentTimeMs = 0,
  durationMs = 0,
  isMuted = false,
  onTogglePlay,
  onSeekToMs,
  onToggleMute,
  onChangeBlurStrength,
  onUpdateLogoOverlay,
  onClearLogoOverlay,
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
  const [scrubWidth, setScrubWidth] = useState(0);
  const { palette, isRgbActive, rgbColorAnim } = useAppTheme();

  const progressRatio = durationMs > 0 ? Math.max(0, Math.min(1, currentTimeMs / durationMs)) : 0;

  const seekResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        if (!onSeekToMs || durationMs <= 0 || scrubWidth <= 0) return;
        const ratio = Math.max(0, Math.min(1, evt.nativeEvent.locationX / scrubWidth));
        onSeekToMs(Math.round(ratio * durationMs));
      },
      onPanResponderMove: (evt) => {
        if (!onSeekToMs || durationMs <= 0 || scrubWidth <= 0) return;
        const ratio = Math.max(0, Math.min(1, evt.nativeEvent.locationX / scrubWidth));
        onSeekToMs(Math.round(ratio * durationMs));
      },
    })
  ).current;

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
              {
                aspectRatio: Math.max(0.42, Math.min(2.2, videoAspectRatio || 9 / 16)),
              },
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
            {(logoOverlay?.imagePath || logoOverlay?.sponsorText) && logoOverlay && (
              <DraggableLogoBox
                logo={logoOverlay}
                containerSize={playerBoxSize}
                onUpdate={onUpdateLogoOverlay}
                onClear={onClearLogoOverlay}
                onDragActiveChange={onBlurDragActiveChange}
              />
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
                onChangeStrength={onChangeBlurStrength}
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

          {onTogglePlay && (
            <View style={localStyles.pillPlayerBar}>
              <TouchableOpacity
                onPress={onTogglePlay}
                style={localStyles.pillPlayBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {isPlaying ? (
                  <Pause color="#0F172A" size={18} fill="#0F172A" />
                ) : (
                  <Play color="#0F172A" size={18} fill="#0F172A" />
                )}
              </TouchableOpacity>

              <Text style={localStyles.pillTimeText}>
                {formatShortTime(currentTimeMs)} / {formatShortTime(durationMs)}
              </Text>

              <View
                style={localStyles.pillTrackWrap}
                onLayout={(e) => setScrubWidth(e.nativeEvent.layout.width)}
                {...seekResponder.panHandlers}
              >
                <View style={localStyles.pillTrackBg}>
                  <View style={[localStyles.pillTrackFill, { width: `${progressRatio * 100}%` }]} />
                </View>
                <View
                  style={[
                    localStyles.pillThumb,
                    { left: `${Math.max(0, Math.min(96, progressRatio * 100))}%` },
                  ]}
                />
              </View>

              {onToggleMute && (
                <TouchableOpacity
                  onPress={onToggleMute}
                  style={localStyles.pillMuteBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  {isMuted ? (
                    <VolumeX color="#0F172A" size={18} />
                  ) : (
                    <Volume2 color="#0F172A" size={18} />
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}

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
    borderColor: 'rgba(255, 255, 255, 0.65)',
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'visible',
  },
  blurClipWrap: {
    ...StyleSheet.absoluteFill,
    borderRadius: 9,
    overflow: 'hidden',
  },
  blurControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  blurStepBtn: {
    width: 18,
    height: 18,
    borderRadius: 999,
    backgroundColor: 'rgba(56, 189, 248, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  blurStepText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 14,
  },
  blurLabel: {
    color: '#F8FAFC',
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
    borderBottomRightRadius: 8,
  },
  blurResizeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  logoOverlayWrap: {
    position: 'absolute',
    zIndex: 22,
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.75)',
    borderStyle: 'dashed',
    borderRadius: 8,
    padding: 2,
  },
  logoResizeHandle: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 20,
    height: 20,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.9)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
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
    backgroundColor: 'rgba(2, 6, 23, 0.75)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  pillPlayerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 10,
    marginVertical: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  pillPlayBtn: {
    padding: 2,
  },
  pillTimeText: {
    color: '#0F172A',
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pillTrackWrap: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
    position: 'relative',
  },
  pillTrackBg: {
    height: 4,
    borderRadius: 999,
    backgroundColor: '#CBD5E1',
    overflow: 'hidden',
  },
  pillTrackFill: {
    height: '100%',
    backgroundColor: '#0F172A',
  },
  pillThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    marginLeft: -7,
  },
  pillMuteBtn: {
    padding: 2,
  },
});
