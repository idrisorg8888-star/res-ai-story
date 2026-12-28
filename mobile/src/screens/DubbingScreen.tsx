import React, { useEffect, useRef, useState } from 'react';
import { ImageBackground, Platform, SafeAreaView, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import {
  AppHeader,
  FloatingSettingsModal,
  RenderControlsCard,
  ScriptAudioCard,
  SrtInspectorView,
  VideoEditModal,
  VideoPreviewCard,
  VideoQueueCard,
  sharedStyles,
  useAppTheme,
} from '../../../src/components';
import { useDubbingWorkflow } from '../hooks/useDubbingWorkflow';

export default function DubbingScreen() {
  const wf = useDubbingWorkflow();
  const { palette } = useAppTheme();
  const { width } = useWindowDimensions();
  const isSplitGrid = width >= 720;
  const [showSrtInspector, setShowSrtInspector] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showEditVideo, setShowEditVideo] = useState(false);
  const [isDraggingBlur, setIsDraggingBlur] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [isPlayerMuted, setIsPlayerMuted] = useState(false);
  const lastAutoCueRef = useRef<number | null>(null);

  const player = useVideoPlayer(wf.activePreviewUri ?? '', (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
  });

  useEffect(() => {
    const subTime = player.addListener('timeUpdate', ({ currentTime }) => {
      wf.setCurrentPlaybackMs(Math.round((currentTime || 0) * 1000));
    });
    const subPlay = player.addListener('playingChange', ({ isPlaying }) => {
      setIsVideoPlaying(isPlaying);
    });
    return () => {
      subTime.remove();
      subPlay.remove();
    };
  }, [player, wf.setCurrentPlaybackMs]);

  const ttsPreviewPlayer = useVideoPlayer(wf.previewAudioUri ?? '', (p) => {
    p.loop = false;
  });

  useEffect(() => {
    if (wf.previewAudioUri) {
      ttsPreviewPlayer.play();
    }
  }, [wf.previewAudioUri, ttsPreviewPlayer]);

  // Mute/duck original Chinese video audio and auto-play generated Khmer TTS cues in sync
  const liveKhmerVoiceSync =
    wf.previewMode === 'dubbed' && !wf.selectedVideo?.dubbedUri && wf.generatedAudioCount > 0;

  useEffect(() => {
    try {
      if (isPlayerMuted) {
        player.muted = true;
        player.volume = 0;
      } else if (liveKhmerVoiceSync) {
        player.muted = !wf.keepBgm;
        player.volume = wf.keepBgm ? Math.max(0, Math.min(1, wf.bgmVolume)) : 0;
      } else {
        player.muted = false;
        player.volume = 1;
      }
    } catch {}
  }, [player, isPlayerMuted, liveKhmerVoiceSync, wf.keepBgm, wf.bgmVolume]);

  useEffect(() => {
    if (!liveKhmerVoiceSync || !isVideoPlaying) {
      if (!isVideoPlaying) {
        lastAutoCueRef.current = null;
        try {
          ttsPreviewPlayer.pause();
        } catch {}
      }
      return;
    }
    const cueIdx = wf.activeCue?.index ?? null;
    if (cueIdx === null) return;
    if (lastAutoCueRef.current === cueIdx) return;
    const generatedUri = wf.cueAudioMap[cueIdx]?.audioUri;
    if (generatedUri) {
      lastAutoCueRef.current = cueIdx;
      wf.setPreviewAudioUri(generatedUri);
    }
  }, [liveKhmerVoiceSync, isVideoPlaying, wf.activeCue, wf.cueAudioMap, ttsPreviewPlayer, wf.setPreviewAudioUri]);

  const handleDropFilesRef = useRef(wf.handleDropFiles);
  handleDropFilesRef.current = wf.handleDropFiles;

  // Global Web Drag & Drop so dropping a video anywhere triggers immediate Auto-Audio Extract + STT
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const win = globalThis as unknown as {
      addEventListener?: (t: string, fn: (e: unknown) => void) => void;
      removeEventListener?: (t: string, fn: (e: unknown) => void) => void;
    };
    if (!win.addEventListener || !win.removeEventListener) return;

    const onDragOver = (evt: unknown) => {
      (evt as { preventDefault?: () => void })?.preventDefault?.();
    };
    const onDrop = (evt: unknown) => {
      const e = evt as {
        preventDefault?: () => void;
        defaultPrevented?: boolean;
        dataTransfer?: {
          files?: ArrayLike<{
            name: string;
            type?: string;
            size?: number;
            text?: () => Promise<string>;
          }>;
        };
      };
      if (e.defaultPrevented) return;
      e.preventDefault?.();
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void handleDropFilesRef.current(e.dataTransfer.files);
      }
    };

    win.addEventListener('dragover', onDragOver);
    win.addEventListener('drop', onDrop);
    return () => {
      win.removeEventListener?.('dragover', onDragOver);
      win.removeEventListener?.('drop', onDrop);
    };
  }, []);

  return (
    <ImageBackground
      source={require('../../assets/tools-bg.jpg')}
      resizeMode="cover"
      style={[localStyles.bgImage, { backgroundColor: palette.bg }]}
    >
      <View style={localStyles.bgScrim} pointerEvents="none" />
      <SafeAreaView style={[sharedStyles.safe, localStyles.safeTransparent]}>
        <ScrollView
          contentContainerStyle={sharedStyles.scrollContent}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={!isDraggingBlur}
        >
        <AppHeader
          isSrtOpen={showSrtInspector}
          srtCueCount={wf.alignedRows.length}
          onToggleSrtView={() => setShowSrtInspector((prev) => !prev)}
          blurCount={wf.blurRegions.length}
          onAddBlur={wf.handleAddBlur}
          onClearBlurs={wf.handleClearBlurs}
          showSubtitles={wf.showSubtitles}
          onToggleSubtitles={() => wf.setShowSubtitles((prev) => !prev)}
          hasVideoEdits={
            wf.flipHorizontal || wf.videoFilter !== 'none' || Boolean(wf.logoOverlay?.imagePath || wf.logoOverlay?.sponsorText)
          }
          onOpenEditVideo={() => setShowEditVideo(true)}
          showSettings={showSettings}
          onToggleSettings={() => setShowSettings((prev) => !prev)}
        />

        {showSrtInspector ? (
          <SrtInspectorView
            videoLabel={wf.selectedVideo?.fileName ?? null}
            scriptSrt={wf.scriptSrt}
            activeSpeakers={wf.activeSpeakers}
            resolvedCues={wf.resolvedCues}
            alignedRows={wf.alignedRows}
            cueAudioMap={wf.cueAudioMap}
            activeCueIndex={wf.activeCue?.index ?? null}
            contextSummary={wf.contextAnalysis.summary}
            sceneType={wf.contextAnalysis.sceneType}
            onChangeScriptSrt={wf.setScriptSrt}
            onUpdateCharacter={wf.handleUpdateCharacter}
            onCycleCueSpeaker={wf.handleCycleCueSpeaker}
            onSeekToMs={(ms) => {
              player.currentTime = Math.max(0, ms / 1000);
            }}
            onPlayCueAudio={(uri) => wf.setPreviewAudioUri(uri)}
            onCloseToMain={() => setShowSrtInspector(false)}
          />
        ) : (
          <>
            <VideoPreviewCard
              hasVideo={Boolean(wf.activePreviewUri)}
              hasDubbed={Boolean(wf.selectedVideo?.dubbedUri) || wf.generatedAudioCount > 0}
              previewMode={wf.previewMode}
              isTranscoding={wf.selectedVideo?.status === 'transcoding'}
              transcodeStage={wf.selectedVideo?.stageText}
              transcodeProgress={wf.selectedVideo?.progress ?? 0}
              activeSubtitleText={wf.activeCue?.text ?? null}
              activeSubtitleSpeaker={wf.activeCue?.speaker ?? null}
              showSubtitles={wf.showSubtitles}
              blurRegions={wf.blurRegions}
              blurStrength={wf.blurStrength}
              flipHorizontal={wf.flipHorizontal}
              videoFilter={wf.videoFilter}
              logoOverlay={wf.logoOverlay}
              videoAspectRatio={
                wf.selectedVideo && wf.selectedVideo.width > 0 && wf.selectedVideo.height > 0
                  ? wf.selectedVideo.width / wf.selectedVideo.height
                  : 9 / 16
              }
              isPlaying={isVideoPlaying}
              currentTimeMs={wf.currentPlaybackMs}
              durationMs={Math.round((wf.selectedVideo?.durationSec ?? 0) * 1000)}
              isMuted={isPlayerMuted}
              onTogglePlay={() => {
                try {
                  if (isVideoPlaying) {
                    player.pause();
                  } else {
                    player.play();
                  }
                } catch {}
              }}
              onSeekToMs={(ms) => {
                try {
                  player.currentTime = Math.max(0, ms / 1000);
                } catch {}
              }}
              onToggleMute={() => setIsPlayerMuted((prev) => !prev)}
              onChangeBlurStrength={wf.setBlurStrength}
              onUpdateLogoOverlay={wf.handleUpdateLogoOverlay}
              onClearLogoOverlay={wf.handleClearLogo}
              onUpdateBlurRegion={wf.handleUpdateBlur}
              onRemoveBlurRegion={wf.handleRemoveBlur}
              onBlurDragActiveChange={setIsDraggingBlur}
              onChangePreviewMode={wf.setPreviewMode}
              onSaveToPhotos={wf.handleSaveToPhotos}
              onShareVideo={wf.handleShareVideo}
              onCopyAndDownloadPackage={wf.handleCopyAndDownloadPackage}
              onPickFromPhotos={wf.handlePickFromPhotos}
              onPickFromFiles={wf.handlePickFromFiles}
              onDropWebFiles={wf.handleDropFiles}
              renderVideoPlayer={() => (
                <VideoView
                  style={localStyles.videoPlayer}
                  player={player}
                  surfaceType="textureView"
                  nativeControls={false}
                  contentFit="contain"
                  fullscreenOptions={{ enable: true }}
                  allowsPictureInPicture
                />
              )}
            />

        <ScriptAudioCard
          scriptSrt={wf.scriptSrt}
          cueCount={wf.parsedCues.length}
          generatedAudioCount={wf.generatedAudioCount}
          isGeneratingAudio={wf.isGeneratingAudio}
          audioGenProgress={wf.audioGenProgress}
          audioGenStage={wf.audioGenStage}
          onChangeScriptSrt={wf.setScriptSrt}
          onPasteScriptSrt={wf.handlePasteScriptSrt}
          onGenerateAudio={wf.handleGenerateAudio}
        />

        <RenderControlsCard
          isDubbing={wf.selectedVideo?.status === 'dubbing'}
          dubbingProgress={wf.selectedVideo?.progress ?? 0}
          dubbingStage={wf.selectedVideo?.stageText}
          hasDubbed={Boolean(wf.selectedVideo?.dubbedUri)}
          onSaveToPhotos={() => void wf.handleSaveToPhotos()}
          onStartDubbing={() => void wf.handleStartDubbing()}
        />

        <VideoQueueCard
          videos={wf.videos}
          selectedId={wf.selectedVideo?.id ?? null}
          hasSelectedVideo={Boolean(wf.selectedVideo)}
          isSplitting={wf.selectedVideo?.status === 'splitting'}
          splitProgress={wf.selectedVideo?.progress ?? 0}
          splitStage={wf.selectedVideo?.stageText}
          isBusy={wf.busyGlobal}
          onSelectVideo={(v) => {
            wf.setSelectedId(v.id);
            wf.setPreviewMode(v.dubbedUri ? 'dubbed' : 'original');
          }}
          onSplitVideo={(mins) => void wf.handleSplitSelected(mins)}
          onMergeAll={() => void wf.handleMergeAll()}
          onClearAll={wf.clearAllVideos}
        />
          </>
        )}
      </ScrollView>

      <FloatingSettingsModal
        visible={showSettings}
        keepBgm={wf.keepBgm}
        removeVocals={wf.removeVocals}
        bgmVolume={wf.bgmVolume}
        blurStrength={wf.blurStrength}
        enableVoiceContext={wf.enableVoiceContext}
        enableLipSync={wf.enableLipSync}
        preserveAudio={wf.preserveAudio}
        contextSummary={wf.contextAnalysis.summary}
        onClose={() => setShowSettings(false)}
        onToggleKeepBgm={wf.setKeepBgm}
        onToggleRemoveVocals={wf.setRemoveVocals}
        onChangeBgmVolume={wf.setBgmVolume}
        onChangeBlurStrength={wf.setBlurStrength}
        onToggleVoiceContext={wf.setEnableVoiceContext}
        onToggleLipSync={wf.setEnableLipSync}
        onTogglePreserveAudio={wf.setPreserveAudio}
      />

      <VideoEditModal
        visible={showEditVideo}
        flipHorizontal={wf.flipHorizontal}
        videoFilter={wf.videoFilter}
        logoOverlay={wf.logoOverlay}
        onClose={() => setShowEditVideo(false)}
        onToggleFlip={wf.setFlipHorizontal}
        onChangeFilter={wf.setVideoFilter}
        onPickLogoImage={() => void wf.handlePickLogoImage()}
        onUpdateLogo={wf.handleUpdateLogoOverlay}
        onClearLogo={wf.handleClearLogo}
      />
      </SafeAreaView>
    </ImageBackground>
  );
}

const localStyles = StyleSheet.create({
  bgImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  bgScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(4, 7, 15, 0.18)',
  },
  safeTransparent: {
    backgroundColor: 'transparent',
  },
  splitGridRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    width: '100%',
  },
  stackCol: {
    width: '100%',
    gap: 12,
  },
  halfCol: {
    flex: 1,
    minWidth: 0,
  },
  videoPlayer: {
    width: '100%',
    height: '100%',
    backgroundColor: '#020617',
  },
});
