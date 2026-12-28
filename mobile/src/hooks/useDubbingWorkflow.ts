import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import {
  type AlignedDialogueRow,
  type DubbingPromptMode,
  type VideoFilterPreset,
  type VideoOverlaySpec,
  VOICE_FEMALE,
  VOICE_MALE,
  alignTranscriptAndTranslation,
  analyzeDialogueContext,
  buildTranslationClipboardPayload,
  exportCuesToSrt,
  findActiveCueAtMs,
  getPromptByMode,
  parseRawTranscriptCues,
  parseSrt,
} from '@resaistory/core';
import {
  autoTranscodeVideo,
  exportNativeBundlePackage,
  extractAudioTrackForStt,
  generateTtsAudioForScript,
  mergeLocalVideos,
  probeLocalVideo,
  resolveCuesWithCharacters,
  runOnDeviceDubbing,
  splitLocalVideo,
} from '../services/mediaMobile';
import {
  type SttConfig,
  loadSttConfig,
  saveSttConfig,
  transcribeAudioFile,
} from '../services/transcriptionMobile';
import type {
  CharacterMappingEntry,
  CueAudioState,
  VideoQueueItem,
} from '../types/video';

export interface DroppedWebFile {
  name: string;
  type?: string;
  size?: number;
  text?: () => Promise<string>;
}

export function useDubbingWorkflow() {
  const [videos, setVideos] = useState<VideoQueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'original' | 'dubbed'>('original');
  const [currentPlaybackMs, setCurrentPlaybackMs] = useState(0);

  const [promptMode, setPromptMode] = useState<DubbingPromptMode>('gender');
  const [transcriptSrt, setTranscriptSrt] = useState('');
  const [autoAttachPrompt, setAutoAttachPrompt] = useState<boolean>(true);
  const [transcriptSelection, setTranscriptSelection] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });

  const [scriptSrt, setScriptSrt] = useState('');
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioGenProgress, setAudioGenProgress] = useState(0);
  const [audioGenStage, setAudioGenStage] = useState('');
  const [cueAudioMap, setCueAudioMap] = useState<Record<number, CueAudioState>>({});
  const [previewAudioUri, setPreviewAudioUri] = useState<string | null>(null);

  const [characterMap, setCharacterMap] = useState<Record<string, CharacterMappingEntry>>({
    'ប្រុស': { speaker: 'ប្រុស', voice: VOICE_MALE, rateOffsetPct: 0 },
    'ស្រី': { speaker: 'ស្រី', voice: VOICE_FEMALE, rateOffsetPct: 0 },
    'អ្នកនិទាន': { speaker: 'អ្នកនិទាន', voice: VOICE_MALE, rateOffsetPct: 0 },
  });
  const [cueSpeakerOverrides, setCueSpeakerOverrides] = useState<Record<number, string>>({});

  const [keepBgm, setKeepBgm] = useState(true);
  const [removeVocals, setRemoveVocals] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.28);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [blurRegions, setBlurRegions] = useState<
    Array<{ id: string; xPct: number; yPct: number; wPct: number; hPct: number }>
  >([]);
  const [blurStrength, setBlurStrength] = useState(14);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [videoFilter, setVideoFilter] = useState<VideoFilterPreset>('none');
  const [logoOverlay, setLogoOverlay] = useState<VideoOverlaySpec | null>(null);
  const [enableVoiceContext, setEnableVoiceContext] = useState(true);
  const [enableLipSync, setEnableLipSync] = useState(true);
  const [preserveAudio, setPreserveAudio] = useState(true);
  const [busyGlobal, setBusyGlobal] = useState(false);
  const [sttConfig, setSttConfigState] = useState<SttConfig>({ provider: 'auto', apiKey: '' });
  const sttConfigRef = useRef<SttConfig>(sttConfig);
  sttConfigRef.current = sttConfig;
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [sttStatusText, setSttStatusText] = useState('');
  const extractedAudioCacheRef = useRef<Record<string, { audioUri: string; fileName: string }>>({});
  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    loadSttConfig().then(setSttConfigState).catch(() => {});
  }, []);

  const updateItem = (id: string, patch: Partial<VideoQueueItem>) => {
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  };

  // SRT State Retention: sync active transcript/script SRT state per video ID
  const setTranscriptSrtBound = (txt: string) => {
    setTranscriptSrt(txt);
    const activeId = selectedIdRef.current;
    if (activeId) {
      updateItem(activeId, { transcriptSrt: txt });
    }
  };

  const setScriptSrtBound = (txt: string) => {
    setScriptSrt(txt);
    const activeId = selectedIdRef.current;
    if (activeId) {
      updateItem(activeId, { scriptSrt: txt });
    }
  };

  // Restore retained SRT & context status whenever user switches active video
  useEffect(() => {
    if (!selectedId) return;
    const item = videos.find((v) => v.id === selectedId);
    if (!item) return;
    setTranscriptSrt(item.transcriptSrt ?? '');
    setScriptSrt(item.scriptSrt ?? '');
    setCueAudioMap({});
    setCueSpeakerOverrides({});
    if (item.sttStatusText !== undefined) {
      setSttStatusText(item.sttStatusText);
    }
  }, [selectedId]);

  const updateSttConfig = async (next: SttConfig) => {
    setSttConfigState(next);
    await saveSttConfig(next);
    if (
      next.apiKey.trim().length >= 16 &&
      selectedVideo &&
      !transcriptSrt.trim() &&
      !isTranscribing
    ) {
      void runAutoExtractAndTranscribe(selectedVideo, next);
    }
  };

  const selectedVideo = useMemo(
    () => videos.find((v) => v.id === selectedId) ?? videos[0] ?? null,
    [videos, selectedId]
  );

  const activePreviewUri = useMemo(() => {
    if (!selectedVideo) return null;
    if (previewMode === 'dubbed' && selectedVideo.dubbedUri) {
      return selectedVideo.dubbedUri;
    }
    return selectedVideo.uri;
  }, [selectedVideo, previewMode]);

  const effectiveSrtInput = scriptSrt.trim() ? scriptSrt : transcriptSrt;
  const parsedCues = useMemo(() => parseSrt(effectiveSrtInput), [effectiveSrtInput]);
  const speakerSeedCues = useMemo(
    () => (parsedCues.length > 0 ? parsedCues : parseRawTranscriptCues(effectiveSrtInput)),
    [parsedCues, effectiveSrtInput]
  );
  const contextAnalysis = useMemo(() => analyzeDialogueContext(speakerSeedCues), [speakerSeedCues]);

  // Subtitles Sync: match current video timestamp against parsed SRT cues
  const activeCue = useMemo(
    () => findActiveCueAtMs(speakerSeedCues, currentPlaybackMs),
    [speakerSeedCues, currentPlaybackMs]
  );

  useEffect(() => {
    if (speakerSeedCues.length === 0) return;
    setCharacterMap((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const cue of speakerSeedCues) {
        const spk = cueSpeakerOverrides[cue.index] ?? cue.speaker;
        if (!next[spk]) {
          next[spk] = {
            speaker: spk,
            voice: cue.voice,
            rateOffsetPct: 0,
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [speakerSeedCues, cueSpeakerOverrides]);

  const resolvedCues = useMemo(
    () =>
      resolveCuesWithCharacters({
        cues: parsedCues,
        characterMap,
        cueSpeakerOverrides,
      }),
    [parsedCues, characterMap, cueSpeakerOverrides]
  );

  const alignedRows: AlignedDialogueRow[] = useMemo(
    () =>
      alignTranscriptAndTranslation(
        transcriptSrt,
        scriptSrt.trim() ? resolvedCues : []
      ),
    [transcriptSrt, scriptSrt, resolvedCues]
  );

  const activeSpeakers = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of resolvedCues) {
      counts[item.cue.speaker] = (counts[item.cue.speaker] ?? 0) + 1;
    }
    const orderedKeys = Array.from(
      new Set([...Object.keys(counts), ...Object.keys(characterMap)])
    );
    return orderedKeys.map((spk) => ({
      entry: characterMap[spk] ?? { speaker: spk, voice: VOICE_MALE, rateOffsetPct: 0 },
      count: counts[spk] ?? 0,
    }));
  }, [resolvedCues, characterMap]);

  const generatedAudioCount = useMemo(
    () => resolvedCues.filter((r) => cueAudioMap[r.cue.index]?.status === 'done').length,
    [resolvedCues, cueAudioMap]
  );

  const runAutoExtractAndTranscribe = async (
    target: {
      id?: string;
      uri: string;
      fileName: string;
      label?: string;
      durationSec?: number;
      width?: number;
      height?: number;
      sizeBytes?: number;
    },
    configOverride?: SttConfig
  ) => {
    const activeCfg = configOverride ?? sttConfigRef.current;
    const targetId = target.id ?? selectedIdRef.current ?? undefined;
    const reportStatus = (msg: string) => {
      if (targetId) updateItem(targetId, { sttStatusText: msg });
      if (!targetId || selectedIdRef.current === targetId) {
        setSttStatusText(msg);
      }
    };

    setIsTranscribing(true);
    reportStatus(`កំពុងទាញយក Audio Track & Context (${target.fileName})...`);
    try {
      const cachedAudio = extractedAudioCacheRef.current[target.uri];
      const extracted = cachedAudio
        ? cachedAudio
        : await extractAudioTrackForStt({
            videoUri: target.uri,
            baseName: target.label || target.fileName,
            fileSizeBytes: target.sizeBytes,
            onProgress: (_pct, stage) => reportStatus(stage),
          });
      extractedAudioCacheRef.current[target.uri] = extracted;

      if (!activeCfg.apiKey.trim()) {
        reportStatus(
          `ទាញយក Audio (${extracted.fileName}) & Context រួចរាល់ — ចុច ⚙️ STT ដើម្បីដាក់ Whisper/Gemini Key`
        );
        return;
      }

      const srtOut = await transcribeAudioFile({
        config: activeCfg,
        audioUri: extracted.audioUri,
        videoUri: target.uri,
        fileName: extracted.fileName,
        detectVoiceContext: enableVoiceContext,
        videoContext: {
          videoId: targetId,
          videoFileName: target.fileName,
          durationSec: target.durationSec,
          width: target.width,
          height: target.height,
        },
        onStatus: reportStatus,
      });

      if (srtOut.trim()) {
        const cues = parseSrt(srtOut);
        const ctxSummary = analyzeDialogueContext(cues).summary;
        const doneMsg = `បំប្លែងសំឡេងទៅជា SRT រួចរាល់ (${cues.length} ឃ្លា)`;
        if (targetId) {
          updateItem(targetId, {
            transcriptSrt: srtOut,
            sttStatusText: doneMsg,
            contextSummary: ctxSummary,
          });
        }
        if (!targetId || selectedIdRef.current === targetId) {
          setTranscriptSrt(srtOut);
          setSttStatusText(doneMsg);
        }
      } else {
        reportStatus('រកមិនឃើញពាក្យនិយាយក្នុង Audio ទេ');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      reportStatus(`STT Error: ${msg}`);
    } finally {
      setIsTranscribing(false);
    }
  };

  const addVideoUris = async (
    items: Array<{ uri: string; name?: string; sizeBytes?: number; initialSrt?: string }>,
    enableAutoTranscode = true
  ) => {
    const addedIds: string[] = [];
    const hadExistingVideos = videos.length > 0;
    let triggeredImmediateStt = false;
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const id = `v_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const fileName = item.name || 'video.mp4';
      const seededTranscript =
        item.initialSrt ?? (!hadExistingVideos && idx === 0 ? transcriptSrt : '');
      const seededScript =
        item.initialSrt ?? (!hadExistingVideos && idx === 0 ? scriptSrt : '');
      const initialItem: VideoQueueItem = {
        id,
        uri: item.uri,
        fileName,
        label: fileName.replace(/\.[^.]+$/, ''),
        durationSec: 0,
        width: 0,
        height: 0,
        hasAudio: true,
        sizeBytes: item.sizeBytes,
        status: enableAutoTranscode ? 'transcoding' : 'ready',
        progress: enableAutoTranscode ? 5 : 0,
        stageText: enableAutoTranscode ? 'កំពុង Auto-Transcode...' : undefined,
        transcriptSrt: seededTranscript,
        scriptSrt: seededScript,
      };
      setVideos((prev) => [...prev, initialItem]);
      if (idx === 0) {
        selectedIdRef.current = id;
        setSelectedId(id);
        setPreviewMode('original');
      }
      addedIds.push(id);

      // Start original-language transcription immediately on drop in parallel with transcode
      if (!triggeredImmediateStt && !seededTranscript.trim()) {
        triggeredImmediateStt = true;
        void runAutoExtractAndTranscribe({
          id,
          uri: item.uri,
          fileName,
          label: fileName.replace(/\.[^.]+$/, ''),
          sizeBytes: item.sizeBytes,
        });
      }

      try {
        const meta = enableAutoTranscode
          ? await autoTranscodeVideo({
              videoUri: item.uri,
              fileName,
              onProgress: (pct, stage) => {
                updateItem(id, { progress: pct, stageText: stage });
              },
            })
          : await probeLocalVideo(item.uri, fileName);

        updateItem(id, {
          uri: meta.uri,
          fileName: meta.fileName,
          durationSec: meta.durationSec,
          width: meta.width,
          height: meta.height,
          hasAudio: meta.hasAudio,
          status: 'ready',
          progress: 0,
          stageText: 'រួចរាល់',
        });
      } catch (err) {
        updateItem(id, {
          status: 'error',
          errorText: err instanceof Error ? err.message : String(err),
          stageText: 'បរាជ័យ',
        });
      }
    }
  };

  // Drop Zone handler (Web Drag & Drop for Video of any size/format + SRT/VTT/TXT files)
  const handleDropFiles = async (rawFiles: ArrayLike<DroppedWebFile>) => {
    const files = Array.from(rawFiles || []);
    const videoItems: Array<{ uri: string; name: string; sizeBytes?: number; initialSrt?: string }> = [];
    let droppedSrtContent = '';

    for (const f of files) {
      const lower = (f.name || '').toLowerCase();
      if (lower.endsWith('.srt') || lower.endsWith('.txt') || lower.endsWith('.vtt')) {
        if (typeof f.text === 'function') {
          const content = await f.text();
          if (content.trim()) {
            droppedSrtContent = content;
          }
        }
        continue;
      }

      const urlApi = (globalThis as unknown as {
        URL?: { createObjectURL?: (obj: unknown) => string };
      }).URL;
      if (urlApi && typeof urlApi.createObjectURL === 'function') {
        const blobUrl = urlApi.createObjectURL(f);
        videoItems.push({
          uri: blobUrl,
          name: f.name || 'video.mp4',
          sizeBytes: typeof f.size === 'number' ? f.size : undefined,
        });
      }
    }

    if (videoItems.length > 0) {
      if (droppedSrtContent) {
        videoItems[0].initialSrt = droppedSrtContent;
        setSttStatusText(`បានភ្ជាប់ SRT (${parseSrt(droppedSrtContent).length} ឃ្លា)`);
      }
      await addVideoUris(videoItems, true);
    } else if (droppedSrtContent) {
      setTranscriptSrtBound(droppedSrtContent);
      setScriptSrtBound(droppedSrtContent);
      setCueAudioMap({});
      setSttStatusText(`បានបញ្ចូល SRT (${parseSrt(droppedSrtContent).length} ឃ្លា)`);
    }
  };

  const handlePickFromPhotos = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('ត្រូវការសិទ្ធិ', 'សូមអនុញ្ញាតឱ្យ RES AI Story Pro iOS ចូលប្រើ Photos ដើម្បីជ្រើសវីដេអូ។');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsMultipleSelection: true,
      quality: 1,
      videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
    });
    if (!res.canceled && res.assets.length > 0) {
      await addVideoUris(
        res.assets.map((a) => ({
          uri: a.uri,
          name: a.fileName ?? 'video.mp4',
          sizeBytes: typeof a.fileSize === 'number' ? a.fileSize : undefined,
        })),
        true
      );
    }
  };

  const handlePickFromFiles = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets.length > 0) {
      await addVideoUris(
        res.assets.map((a) => ({
          uri: a.uri,
          name: a.name,
          sizeBytes: typeof a.size === 'number' ? a.size : undefined,
        })),
        true
      );
    }
  };

  const handleImportSrtFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/plain', 'application/x-subrip', '*/*'],
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets[0]) {
      try {
        const text = await new File(res.assets[0].uri).text();
        setTranscriptSrt(text);
      } catch (err) {
        Alert.alert('អានឯកសារ SRT បរាជ័យ', err instanceof Error ? err.message : String(err));
      }
    }
  };

  const buildCopyWithPromptPayload = (overrideSelectedText?: string) => {
    const hasSelection =
      transcriptSelection.end > transcriptSelection.start &&
      transcriptSelection.end <= transcriptSrt.length;
    const selectedSlice =
      overrideSelectedText !== undefined
        ? overrideSelectedText
        : hasSelection
          ? transcriptSrt.slice(transcriptSelection.start, transcriptSelection.end)
          : transcriptSrt;

    const videoRes =
      selectedVideo?.width && selectedVideo?.height
        ? `${selectedVideo.width}x${selectedVideo.height}`
        : undefined;

    return buildTranslationClipboardPayload({
      mode: promptMode,
      srtText: selectedSlice,
      videoFileName: selectedVideo?.fileName,
      videoDurationSec: selectedVideo?.durationSec,
      videoResolution: videoRes,
      videoId: selectedVideo?.id,
      speakerSummary: contextAnalysis.totalCues > 0 ? contextAnalysis.summary : undefined,
      autoAttachPrompt,
    });
  };

  const handleCopyTranscribe = async () => {
    const payload = buildCopyWithPromptPayload();
    await Clipboard.setStringAsync(payload);
    Alert.alert(
      'បានចម្លង Prompt + SRT រួចរាល់',
      'សូម Upload វីដេអូដោយផ្ទាល់ តាមប៊ូតុន ‘+’ ចូលទៅក្នុង Gemini សិន មុននឹង Paste'
    );
  };

  const handlePasteTranscript = async () => {
    const text = await Clipboard.getStringAsync();
    if (!text.trim()) {
      Alert.alert('Clipboard ទទេ', 'មិនមានអត្ថបទ SRT ក្នុង Clipboard ទេ។');
      return;
    }
    setTranscriptSrtBound(text);
  };

  const handlePasteScriptSrt = async () => {
    const text = await Clipboard.getStringAsync();
    if (!text.trim()) {
      Alert.alert('Clipboard ទទេ', 'មិនមានអត្ថបទបកប្រែ (SRT) ក្នុង Clipboard ទេ។');
      return;
    }
    setScriptSrtBound(text);
    setCueAudioMap({});
    setCueSpeakerOverrides({});
  };

  const handleCopyAndDownloadPackage = async () => {
    const videoUri = activePreviewUri;
    const baseName = selectedVideo?.label || 'RES_AI_Story_Pro';
    const videoFileName = selectedVideo?.fileName || `${baseName}.mp4`;

    // 1. Collect SRT & prompt payload from state, preserving video context
    const srtContent = scriptSrt.trim()
      ? scriptSrt.trim()
      : parsedCues.length > 0
        ? exportCuesToSrt(parsedCues, true)
        : transcriptSrt.trim();

    const videoRes =
      selectedVideo?.width && selectedVideo?.height
        ? `${selectedVideo.width}x${selectedVideo.height}`
        : undefined;

    const basePromptText = buildTranslationClipboardPayload({
      mode: promptMode,
      srtText: srtContent || undefined,
      videoFileName,
      videoDurationSec: selectedVideo?.durationSec,
      videoResolution: videoRes,
      videoId: selectedVideo?.id,
      speakerSummary: contextAnalysis.totalCues > 0 ? contextAnalysis.summary : undefined,
      autoAttachPrompt,
    });

    await Clipboard.setStringAsync(basePromptText);

    if (Platform.OS !== 'web') {
      // Optionally keep separate local files (no ZIP, no file path injected into Clipboard text)
      await exportNativeBundlePackage({
        baseName,
        videoUri,
        videoFileName,
        durationSec: selectedVideo?.durationSec,
        width: selectedVideo?.width,
        height: selectedVideo?.height,
        cueCount: parsedCues.length,
        mode: promptMode,
        txtContent: basePromptText,
        srtContent,
      });
    }

    Alert.alert(
      'បានចម្លង Prompt រួចរាល់',
      'សូម Upload វីដេអូដោយផ្ទាល់ តាមប៊ូតុន ‘+’ ចូលទៅក្នុង Gemini សិន មុននឹង Paste'
    );
  };

  const handleUpdateCharacter = (speaker: string, patch: Partial<CharacterMappingEntry>) => {
    setCharacterMap((prev) => {
      const current = prev[speaker] ?? {
        speaker,
        voice: VOICE_MALE,
        rateOffsetPct: 0,
      };
      const handleAddBlur = () => {
    setBlurRegions((prev) => {
      const n = prev.length;
      const offset = (n % 5) * 0.04;
      return [
        ...prev,
        {
          id: `blur_${Date.now()}_${n}`,
          xPct: Math.min(0.6, 0.12 + offset),
          yPct: Math.min(0.75, 0.72 - (n % 4) * 0.08),
          wPct: 0.76,
          hPct: 0.11,
        },
      ];
    });
  };

  const handleUpdateBlur = (
    id: string,
    patch: Partial<{ xPct: number; yPct: number; wPct: number; hPct: number }>
  ) => {
    setBlurRegions((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const handleRemoveBlur = (id: string) => {
    setBlurRegions((prev) => prev.filter((b) => b.id !== id));
  };

  const handleClearBlurs = () => {
    setBlurRegions([]);
  };

  const handlePickLogoImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('ត្រូវការសិទ្ធិ', 'សូមអនុញ្ញាតឱ្យចូលប្រើ Photos ដើម្បីជ្រើសរូប Logo / Sponsor។');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (!res.canceled && res.assets.length > 0) {
        const uri = res.assets[0].uri;
        setLogoOverlay((prev) => ({
          imagePath: uri,
          sponsorText: prev?.sponsorText ?? '',
          xPct: prev?.xPct ?? 0.05,
          yPct: prev?.yPct ?? 0.05,
          scalePct: prev?.scalePct ?? 0.24,
        }));
      }
    } catch (err) {
      Alert.alert('ជ្រើសរូប Logo បរាជ័យ', err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateLogoOverlay = (patch: Partial<VideoOverlaySpec>) => {
    setLogoOverlay((prev) => ({
      imagePath: prev?.imagePath,
      sponsorText: prev?.sponsorText ?? '',
      xPct: prev?.xPct ?? 0.05,
      yPct: prev?.yPct ?? 0.05,
      scalePct: prev?.scalePct ?? 0.24,
      ...patch,
    }));
  };

  const handleClearLogo = () => {
    setLogoOverlay(null);
  };

  return {
        ...prev,
        [speaker]: { ...current, ...patch },
      };
    });
    setCueAudioMap((prev) => {
      const next = { ...prev };
      for (const item of resolvedCues) {
        if (item.cue.speaker === speaker) {
          delete next[item.cue.index];
        }
      }
      return next;
    });
  };

  const handleCycleCueSpeaker = (cueIndex: number, currentSpeaker: string) => {
    const keys = activeSpeakers.map((s) => s.entry.speaker);
    if (keys.length < 2) return;
    const idx = keys.indexOf(currentSpeaker);
    const nextSpeaker = keys[(idx + 1) % keys.length];
    setCueSpeakerOverrides((prev) => ({ ...prev, [cueIndex]: nextSpeaker }));
    setCueAudioMap((prev) => {
      const next = { ...prev };
      delete next[cueIndex];
      return next;
    });
  };

  const handleGenerateAudio = async () => {
    if (resolvedCues.length === 0) {
      Alert.alert('មិនមាន Script SRT', 'សូម Paste SRT ចូលក្នុងប្រអប់ Script / Translation ជាមុនសិន។');
      return;
    }

    setIsGeneratingAudio(true);
    setAudioGenProgress(0);
    setAudioGenStage('កំពុងចាប់ផ្តើមបង្កើតសំឡេង (TTS)...');
    setCueAudioMap({});

    try {
      const totalMs = Math.round((selectedVideo?.durationSec ?? 0) * 1000);
      const map = await generateTtsAudioForScript({
        resolvedCues,
        totalDurationMs: totalMs,
        onCueState: (cueIndex, state) => {
          setCueAudioMap((prev) => ({ ...prev, [cueIndex]: state }));
        },
        onProgress: (pct, stage) => {
          setAudioGenProgress(pct);
          setAudioGenStage(stage);
        },
      });
      const okCount = Object.values(map).filter((s) => s.status === 'done').length;
      if (okCount === 0) {
        Alert.alert('បរាជ័យ', 'មិនអាចបង្កើតសំឡេង TTS បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ឬអត្ថបទ SRT។');
      } else {
        setPreviewMode('dubbed');
      }
    } catch (err) {
      Alert.alert('បង្កើតសំឡេងបរាជ័យ', err instanceof Error ? err.message : String(err));
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handleStartDubbing = async () => {
    if (!selectedVideo) {
      Alert.alert('គ្មានវីដេអូ', 'សូមជ្រើសរើសវីដេអូជាមុនសិន។');
      return;
    }
    const hasVideoEdits =
      blurRegions.length > 0 ||
      flipHorizontal ||
      videoFilter !== 'none' ||
      Boolean(logoOverlay?.imagePath);
    if (resolvedCues.length === 0 && !hasVideoEdits) {
      Alert.alert('គ្មានទិន្នន័យ Export', 'សូម Paste អត្ថបទ SRT ឬដាក់ Blur / Logo / Flip ជាមុនសិន។');
      return;
    }

    const targetId = selectedVideo.id;
    updateItem(targetId, {
      status: 'dubbing',
      progress: 1,
      stageText: 'កំពុងរៀបចំ...',
      errorText: undefined,
    });

    try {
      const result = await runOnDeviceDubbing({
        videoUri: selectedVideo.uri,
        videoLabel: selectedVideo.label,
        srtText: effectiveSrtInput,
        resolvedCues,
        cueAudioMap,
        keepBgm,
        removeVocals,
        bgmVolume,
        enableLipSync,
        preserveAudio,
        blurRegions,
        blurStrength,
        flipHorizontal,
        videoFilter,
        logoOverlay,
        onProgress: (percent, stage) => {
          updateItem(targetId, { progress: percent, stageText: stage });
        },
      });
      updateItem(targetId, {
        status: 'done',
        progress: 100,
        stageText: `រួចរាល់ (${result.cueCount} ឃ្លា)`,
        dubbedUri: result.outputUri,
      });
      setPreviewMode('dubbed');
      Alert.alert(
        'Export វីដេអូរួចរាល់',
        `បានបញ្ចូលសំឡេង ${result.cueCount} ឃ្លាដោយជោគជ័យ! ចុច "រក្សាទុក" ដើម្បីរក្សាទុកចូលទូរស័ព្ទ។`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      updateItem(targetId, { status: 'error', errorText: msg, stageText: 'មានបញ្ហា' });
      Alert.alert('ការបញ្ចូលសំឡេងបរាជ័យ', msg);
    }
  };

  const handleSaveToPhotos = async () => {
    const uri = selectedVideo?.dubbedUri ?? selectedVideo?.uri;
    if (!uri) {
      Alert.alert('គ្មានវីដេអូ', 'សូមជ្រើសរើស ឬ Export វីដេអូជាមុនសិន។');
      return;
    }
    try {
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('ត្រូវការសិទ្ធិ', 'សូមអនុញ្ញាតឱ្យរក្សាទុកវីដេអូទៅ Gallery / Photos។');
        return;
      }
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('ជោគជ័យ', 'បានរក្សាទុកវីដេអូចូលក្នុងវិចិត្រសាល (Gallery / Photos) រួចរាល់!');
    } catch (err) {
      Alert.alert('រក្សាទុកបរាជ័យ', err instanceof Error ? err.message : String(err));
    }
  };

  const handleShareVideo = async () => {
    const uri = selectedVideo?.dubbedUri ?? selectedVideo?.uri;
    if (!uri) return;
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri);
    }
  };

  const handleSplitSelected = async (chunkMinutes: number) => {
    if (!selectedVideo || busyGlobal) return;
    setBusyGlobal(true);
    updateItem(selectedVideo.id, { status: 'splitting', progress: 0, stageText: 'កំពុងកាត់វីដេអូ...' });
    try {
      const parts = await splitLocalVideo({
        videoUri: selectedVideo.uri,
        baseName: selectedVideo.label,
        chunkMinutes,
        onProgress: (pct, stage) => {
          updateItem(selectedVideo.id, { progress: pct, stageText: stage });
        },
      });
      updateItem(selectedVideo.id, { status: 'ready', progress: 0, stageText: undefined });
      const newItems: VideoQueueItem[] = parts.map((m, idx) => ({
        id: `part_${Date.now()}_${idx}`,
        uri: m.uri,
        fileName: m.fileName,
        label: `${selectedVideo.label} (ភាគ ${idx + 1})`,
        durationSec: m.durationSec,
        width: m.width,
        height: m.height,
        hasAudio: m.hasAudio,
        status: 'ready',
        progress: 0,
      }));
      setVideos((prev) => [...prev, ...newItems]);
      Alert.alert('កាត់រួចរាល់', `បានបំបែកជា ${newItems.length} ភាគ!`);
    } catch (err) {
      updateItem(selectedVideo.id, { status: 'ready', progress: 0, stageText: undefined });
      Alert.alert('កាត់វីដេអូបរាជ័យ', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyGlobal(false);
    }
  };

  const handleMergeAll = async () => {
    if (videos.length < 2 || busyGlobal) {
      Alert.alert('ត្រូវការវីដេអូយ៉ាងតិច ២', 'សូមបន្ថែមវីដេអូយ៉ាងតិច ២ ដើម្បីតភ្ជាប់។');
      return;
    }
    setBusyGlobal(true);
    try {
      const uris = videos.map((v) => v.dubbedUri ?? v.uri);
      const merged = await mergeLocalVideos({
        videoUris: uris,
        onProgress: () => {},
      });
      const item: VideoQueueItem = {
        id: `merged_${Date.now()}`,
        uri: merged.uri,
        fileName: merged.fileName,
        label: 'វីដេអូតភ្ជាប់រួម',
        durationSec: merged.durationSec,
        width: merged.width,
        height: merged.height,
        hasAudio: merged.hasAudio,
        status: 'done',
        progress: 100,
        dubbedUri: merged.uri,
      };
      setVideos((prev) => [...prev, item]);
      setSelectedId(item.id);
      setPreviewMode('dubbed');
      Alert.alert('ជោគជ័យ', 'បានតភ្ជាប់វីដេអូទាំងអស់ចូលគ្នារួចរាល់!');
    } catch (err) {
      Alert.alert('តភ្ជាប់វីដេអូបរាជ័យ', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyGlobal(false);
    }
  };

  const handleAddBlur = () => {
    setBlurRegions((prev) => {
      const n = prev.length;
      const offset = (n % 5) * 0.04;
      return [
        ...prev,
        {
          id: `blur_${Date.now()}_${n}`,
          xPct: Math.min(0.6, 0.12 + offset),
          yPct: Math.min(0.75, 0.72 - (n % 4) * 0.08),
          wPct: 0.76,
          hPct: 0.11,
        },
      ];
    });
  };

  const handleUpdateBlur = (
    id: string,
    patch: Partial<{ xPct: number; yPct: number; wPct: number; hPct: number }>
  ) => {
    setBlurRegions((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const handleRemoveBlur = (id: string) => {
    setBlurRegions((prev) => prev.filter((b) => b.id !== id));
  };

  const handleClearBlurs = () => {
    setBlurRegions([]);
  };

  const handlePickLogoImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('ត្រូវការសិទ្ធិ', 'សូមអនុញ្ញាតឱ្យចូលប្រើ Photos ដើម្បីជ្រើសរូប Logo / Sponsor។');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (!res.canceled && res.assets.length > 0) {
        const uri = res.assets[0].uri;
        setLogoOverlay((prev) => ({
          imagePath: uri,
          sponsorText: prev?.sponsorText ?? '',
          xPct: prev?.xPct ?? 0.05,
          yPct: prev?.yPct ?? 0.05,
          scalePct: prev?.scalePct ?? 0.24,
        }));
      }
    } catch (err) {
      Alert.alert('ជ្រើសរូប Logo បរាជ័យ', err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateLogoOverlay = (patch: Partial<VideoOverlaySpec>) => {
    setLogoOverlay((prev) => ({
      imagePath: prev?.imagePath,
      sponsorText: prev?.sponsorText ?? '',
      xPct: prev?.xPct ?? 0.05,
      yPct: prev?.yPct ?? 0.05,
      scalePct: prev?.scalePct ?? 0.24,
      ...patch,
    }));
  };

  const handleClearLogo = () => {
    setLogoOverlay(null);
  };

  return {
    videos,
    selectedVideo,
    selectedId,
    setSelectedId,
    previewMode,
    setPreviewMode,
    activePreviewUri,
    currentPlaybackMs,
    setCurrentPlaybackMs,
    activeCue,
    promptMode,
    setPromptMode,
    transcriptSrt,
    setTranscriptSrt: setTranscriptSrtBound,
    autoAttachPrompt,
    setAutoAttachPrompt,
    setTranscriptSelection,
    buildCopyWithPromptPayload,
    scriptSrt,
    setScriptSrt: (txt: string) => {
      setScriptSrtBound(txt);
      setCueAudioMap({});
    },
    isGeneratingAudio,
    audioGenProgress,
    audioGenStage,
    cueAudioMap,
    previewAudioUri,
    setPreviewAudioUri,
    parsedCues,
    resolvedCues,
    alignedRows,
    activeSpeakers,
    generatedAudioCount,
    keepBgm,
    setKeepBgm,
    removeVocals,
    setRemoveVocals,
    bgmVolume,
    setBgmVolume,
    showSubtitles,
    setShowSubtitles,
    blurRegions,
    blurStrength,
    setBlurStrength,
    flipHorizontal,
    setFlipHorizontal,
    videoFilter,
    setVideoFilter,
    logoOverlay,
    handlePickLogoImage,
    handleUpdateLogoOverlay,
    handleClearLogo,
    handleAddBlur,
    handleUpdateBlur,
    handleRemoveBlur,
    handleClearBlurs,
    enableVoiceContext,
    setEnableVoiceContext,
    enableLipSync,
    setEnableLipSync,
    preserveAudio,
    setPreserveAudio,
    contextAnalysis,
    busyGlobal,
    sttConfig,
    updateSttConfig,
    isTranscribing,
    sttStatusText,
    runAutoExtractAndTranscribe,
    handleDropFiles,
    handlePickFromPhotos,
    handlePickFromFiles,
    handleImportSrtFile,
    handleCopyTranscribe,
    handlePasteTranscript,
    handlePasteScriptSrt,
    handleCopyAndDownloadPackage,
    handleUpdateCharacter,
    handleCycleCueSpeaker,
    handleGenerateAudio,
    handleStartDubbing,
    handleSaveToPhotos,
    handleShareVideo,
    handleSplitSelected,
    handleMergeAll,
    clearAllVideos: () => {
      setVideos([]);
      setSelectedId(null);
    },
  };
}
