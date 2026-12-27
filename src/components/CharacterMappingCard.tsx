import React from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Play, Users } from 'lucide-react-native';
import {
  type AlignedDialogueRow,
  type SrtCue,
  VOICE_FEMALE,
  VOICE_MALE,
} from '@resaistory/core';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

export interface CharacterMappingItem {
  speaker: string;
  voice: string;
  rateOffsetPct: number;
}

export interface CueAudioStatusItem {
  status: 'idle' | 'generating' | 'done' | 'error';
  audioUri?: string;
  error?: string;
}

export interface ResolvedTimelineCue {
  cue: SrtCue;
  voice: string;
}

interface CharacterMappingCardProps {
  activeSpeakers: Array<{ entry: CharacterMappingItem; count: number }>;
  resolvedCues: ResolvedTimelineCue[];
  alignedRows?: AlignedDialogueRow[];
  cueAudioMap: Record<number, CueAudioStatusItem>;
  activeCueIndex?: number | null;
  contextSummary?: string;
  sceneType?: string;
  onUpdateCharacter: (speaker: string, patch: Partial<CharacterMappingItem>) => void;
  onCycleCueSpeaker: (cueIndex: number, currentSpeaker: string) => void;
  onSeekToMs?: (ms: number) => void;
  onPlayCueAudio: (audioUri: string) => void;
}

interface SpeakerColorTheme {
  accent: string;
  border: string;
  bg: string;
  text: string;
}

const SPEAKER_COLOR_THEMES: SpeakerColorTheme[] = [
  { accent: '#EC4899', border: '#F472B6', bg: 'rgba(236, 72, 153, 0.16)', text: '#F9A8D4' }, // Pink
  { accent: '#38BDF8', border: '#60A5FA', bg: 'rgba(56, 189, 248, 0.16)', text: '#BAE6FD' }, // Sky Blue
  { accent: '#14B8A6', border: '#2DD4BF', bg: 'rgba(20, 184, 166, 0.16)', text: '#99F6E4' }, // Teal
  { accent: '#F59E0B', border: '#FBBF24', bg: 'rgba(245, 158, 11, 0.16)', text: '#FDE68A' }, // Amber
  { accent: '#A855F7', border: '#C084FC', bg: 'rgba(168, 85, 247, 0.16)', text: '#E9D5FF' }, // Purple
  { accent: '#10B981', border: '#34D399', bg: 'rgba(16, 185, 129, 0.16)', text: '#A7F3D0' }, // Emerald
  { accent: '#F43F5E', border: '#FB7185', bg: 'rgba(244, 63, 94, 0.16)', text: '#FECDD3' }, // Rose
];

function getSpeakerColorTheme(speaker: string, voice: string): SpeakerColorTheme {
  const s = (speaker || '').trim();
  if (/តួបន្ទាប់ប្រុស|បន្ទាប់/i.test(s)) return SPEAKER_COLOR_THEMES[0];
  if (/លោកយាយ|ម៉ាក់|ម្តាយ|grandma|mother/i.test(s)) return SPEAKER_COLOR_THEMES[1];
  if (/តួឯកស្រី|កូនស្រី|នាង|ស្រី/i.test(s) && voice === VOICE_FEMALE) return SPEAKER_COLOR_THEMES[2];
  if (/តួរងប្រុស|ប្រុស/i.test(s) && !/អ្នកនិទាន/.test(s)) return SPEAKER_COLOR_THEMES[3];
  if (/តួរងស្រី|អ្នកនិទាន|narrator/i.test(s)) return SPEAKER_COLOR_THEMES[4];

  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return SPEAKER_COLOR_THEMES[hash % SPEAKER_COLOR_THEMES.length];
}

function getSceneContextLabel(sceneType?: string): string {
  if (sceneType === 'fast_action') return 'សាច់រឿងលឿន';
  if (sceneType === 'dialogue') return 'សន្ទនាតួអង្គ';
  if (sceneType === 'single_speaker') return 'និទាន / ទោល';
  return 'សាច់រឿងទូទៅ';
}

function formatCompactMobileSpan(startMs: number, endMs: number): string {
  const fmt = (ms: number) => {
    const c = Math.max(0, Math.round(ms));
    const m = Math.floor(c / 60000);
    const s = Math.floor((c % 60000) / 1000);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  return `${fmt(startMs)}-${fmt(endMs)}`;
}

const WEB_ELLIPSIS_STYLE =
  Platform.OS === 'web'
    ? ({
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      } as Record<string, unknown>)
    : undefined;

function formatSotTimecode(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const m = Math.floor(clamped / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const rem = clamped % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}

export function CharacterMappingCard({
  activeSpeakers,
  resolvedCues,
  alignedRows,
  cueAudioMap,
  activeCueIndex,
  contextSummary,
  sceneType,
  onUpdateCharacter,
  onCycleCueSpeaker,
  onSeekToMs,
  onPlayCueAudio,
}: CharacterMappingCardProps) {
  const { palette } = useAppTheme();
  const { width } = useWindowDimensions();
  const isCompactWidth = width < 520;
  const secText = palette.mode === 'light' ? '#0F172A' : '#E2E8F0';

  const displayRows: AlignedDialogueRow[] =
    alignedRows && alignedRows.length > 0
      ? alignedRows
      : resolvedCues.map((r) => ({
          cue: r.cue,
          voice: r.voice,
          originalText: '',
          translatedText: r.cue.text,
          hasTranslation: true,
        }));

  const hasDualColumns = displayRows.some(
    (r) =>
      Boolean(r.originalText) &&
      Boolean(r.translatedText) &&
      r.originalText !== r.translatedText
  );

  return (
    <RgbGlowCard>
      <View style={styles.cardHeaderRow}>
        <View style={styles.titleIconRow}>
          <Users color="#38BDF8" size={17} />
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            បន្ទាត់សន្ទនា (SOT) • {resolvedCues.length} បន្ទាត់
          </Text>
        </View>
        <View style={styles.sotContextBadge}>
          <Text style={styles.sotContextBadgeText}>{getSceneContextLabel(sceneType)}</Text>
        </View>
      </View>

      <Text style={[styles.subLabel, { color: palette.textMuted }]}>
        {contextSummary ||
          'កំណត់ Badge តួអង្គតាម Timecode និងបង្ហាញអត្ថន័យ/បរិបទសន្ទនា (ចុចលើជួរដើម្បីលោតឈុត ឬចុច Badge ដើម្បីប្តូរតួអង្គ)'}
      </Text>

      <Text style={[styles.timelineHeading, { color: palette.text }]}>
        {hasDualColumns
          ? `តារាង Transcript ដើម ↔ បកប្រែ (${displayRows.length} ឃ្លា)`
          : `បញ្ជីសន្ទនាតាមកាលកំណត់ SRT (${displayRows.length} ឃ្លា)`}
      </Text>

      {displayRows.length === 0 ? (
        <View style={[styles.emptyTimeline, { backgroundColor: palette.surfaceAlt }]}>
          <Text style={[styles.subLabel, { color: palette.textMuted }]}>
            មិនទាន់មានឃ្លាសន្ទនាទេ — សូម Paste SRT ឬទម្លាក់វីដេអូដើម្បីបង្ហាញផ្ទាំង SOT។
          </Text>
        </View>
      ) : (
        <View style={styles.timelineList}>
          <View style={[styles.cueHeaderRow, isCompactWidth && localStyles.compactRow, { borderColor: palette.border }]}>
            <View style={[styles.cueIndexHeader, isCompactWidth && localStyles.compactIndexCol]}>
              <Text style={[styles.cueHeaderCell, { color: palette.textMuted }]}>#</Text>
            </View>
            {isCompactWidth ? (
              <View style={localStyles.compactSpanCol}>
                <Text numberOfLines={1} style={[styles.cueHeaderCell, localStyles.compactHeaderText, { color: palette.textMuted }]}>
                  ពេលវេលា
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.cueSingleTimeCol}>
                  <Text numberOfLines={1} style={[styles.cueHeaderCell, { color: palette.textMuted }]}>
                    ចាប់ផ្ដើម
                  </Text>
                </View>
                <View style={styles.cueSingleTimeCol}>
                  <Text numberOfLines={1} style={[styles.cueHeaderCell, { color: palette.textMuted }]}>
                    បញ្ចប់
                  </Text>
                </View>
              </>
            )}
            <View style={[styles.cueSpeakerCol, isCompactWidth && localStyles.compactSpeakerCol]}>
              <Text numberOfLines={1} style={[styles.cueHeaderCell, isCompactWidth && localStyles.compactHeaderText, { color: palette.textMuted }]}>
                តួអង្គ
              </Text>
            </View>
            <View style={[styles.cuePlayHeaderCol, isCompactWidth && localStyles.compactPlayCol]} />
            {hasDualColumns ? (
              <>
                <View style={localStyles.dualOrigCol}>
                  <Text numberOfLines={1} style={[styles.cueHeaderCell, isCompactWidth && localStyles.compactHeaderText, { color: palette.textMuted }]}>
                    Transcript ដើម
                  </Text>
                </View>
                <View style={localStyles.dualTransCol}>
                  <Text numberOfLines={1} style={[styles.cueHeaderCell, isCompactWidth && localStyles.compactHeaderText, { color: '#38BDF8' }]}>
                    បកប្រែ (ស្អាត)
                  </Text>
                </View>
              </>
            ) : (
              <View style={styles.cueTextCell}>
                <Text numberOfLines={1} style={[styles.cueHeaderCell, isCompactWidth && localStyles.compactHeaderText, { color: palette.textMuted }]}>
                  អត្ថន័យ & បរិបទ
                </Text>
              </View>
            )}
          </View>

          {displayRows.map(({ cue, voice, originalText, translatedText, hasTranslation }) => {
            const audioState = cueAudioMap[cue.index];
            const spkTheme = getSpeakerColorTheme(cue.speaker, voice);
            const isActiveSynced = activeCueIndex === cue.index;
            const durMs = Math.max(250, cue.endMs - cue.startMs);
            const activeText = hasTranslation ? translatedText : originalText;
            const isFastCue = activeText.replace(/\s+/g, '').length / (durMs / 1000) >= 14.5;

            return (
              <View key={cue.index} style={styles.cueRowWrap}>
                <View
                  style={[
                    styles.cueRow,
                    isCompactWidth && localStyles.compactRow,
                    { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
                    isActiveSynced && localStyles.cueRowSynced,
                  ]}
                >
                  <TouchableOpacity
                    style={[
                      styles.cueIndexCircle,
                      isCompactWidth && localStyles.compactIndexCircle,
                      { backgroundColor: spkTheme.accent },
                    ]}
                    onPress={() => onSeekToMs?.(cue.startMs)}
                  >
                    <Text style={[styles.cueIndexText, isCompactWidth && localStyles.compactIndexText]}>
                      {cue.index}
                    </Text>
                  </TouchableOpacity>

                  {isCompactWidth ? (
                    <TouchableOpacity
                      style={localStyles.compactSpanCol}
                      onPress={() => onSeekToMs?.(cue.startMs)}
                    >
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="clip"
                        style={[
                          styles.cueTime,
                          localStyles.compactTimeText,
                          WEB_ELLIPSIS_STYLE,
                          { color: palette.textMuted },
                          isActiveSynced && localStyles.cueTimeActive,
                        ]}
                      >
                        {formatCompactMobileSpan(cue.startMs, cue.endMs)}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      <TouchableOpacity
                        style={styles.cueSingleTimeCol}
                        onPress={() => onSeekToMs?.(cue.startMs)}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.cueTime,
                            WEB_ELLIPSIS_STYLE,
                            { color: palette.textMuted },
                            isActiveSynced && localStyles.cueTimeActive,
                          ]}
                        >
                          {formatSotTimecode(cue.startMs)}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.cueSingleTimeCol}
                        onPress={() => onSeekToMs?.(cue.endMs)}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.cueTime,
                            WEB_ELLIPSIS_STYLE,
                            { color: palette.textMuted },
                            isActiveSynced && localStyles.cueTimeActive,
                          ]}
                        >
                          {formatSotTimecode(cue.endMs)}
                        </Text>
                      </TouchableOpacity>
                    </>
                  )}

                  <View style={[styles.cueSpeakerCol, isCompactWidth && localStyles.compactSpeakerCol]}>
                    <TouchableOpacity
                      style={[
                        styles.cueSpeakerBadge,
                        isCompactWidth && localStyles.compactSpeakerBadge,
                        {
                          backgroundColor: spkTheme.bg,
                          borderColor: spkTheme.border,
                          borderWidth: 1,
                        },
                      ]}
                      onPress={() => onCycleCueSpeaker(cue.index, cue.speaker)}
                    >
                      <View style={[styles.cueSpeakerDot, { backgroundColor: spkTheme.accent }]} />
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[
                          styles.cueSpeakerText,
                          isCompactWidth && localStyles.compactSpeakerText,
                          WEB_ELLIPSIS_STYLE,
                          { color: spkTheme.text },
                        ]}
                      >
                        {cue.speaker}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.playCueBtn,
                      isCompactWidth && localStyles.compactPlayBtn,
                      audioState?.status === 'done' && audioState.audioUri
                        ? styles.playCueBtnReady
                        : undefined,
                    ]}
                    onPress={() => {
                      if (audioState?.status === 'done' && audioState.audioUri) {
                        onPlayCueAudio(audioState.audioUri);
                      } else {
                        onSeekToMs?.(cue.startMs);
                      }
                    }}
                  >
                    {audioState?.status === 'generating' ? (
                      <ActivityIndicator color="#38BDF8" size="small" />
                    ) : (
                      <Play color="#E2E8F0" size={isCompactWidth ? 9 : 10} />
                    )}
                  </TouchableOpacity>

                  {hasDualColumns ? (
                    <>
                      <View style={localStyles.dualOrigCol}>
                        <Text
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={[
                            styles.cueText,
                            isCompactWidth && localStyles.compactCueText,
                            WEB_ELLIPSIS_STYLE,
                            { color: palette.textMuted },
                          ]}
                        >
                          {originalText || '—'}
                        </Text>
                      </View>
                      <View style={localStyles.dualTransCol}>
                        <Text
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={[
                            styles.cueText,
                            isCompactWidth && localStyles.compactCueText,
                            WEB_ELLIPSIS_STYLE,
                            { color: palette.text },
                          ]}
                        >
                          {isFastCue ? '⚡ ' : ''}
                          {translatedText || cue.text}
                        </Text>
                      </View>
                    </>
                  ) : (
                    <View style={styles.cueTextCell}>
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[
                          styles.cueText,
                          isCompactWidth && localStyles.compactCueText,
                          WEB_ELLIPSIS_STYLE,
                          { color: palette.text },
                        ]}
                      >
                        {isFastCue ? '⚡ ' : ''}
                        {activeText || cue.text}
                      </Text>
                    </View>
                  )}
                </View>

                {audioState?.status === 'error' && (
                  <Text style={styles.cueError}>{audioState.error}</Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </RgbGlowCard>
  );
}

const localStyles = StyleSheet.create({
  compactRow: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    gap: 4,
  },
  compactHeaderText: {
    fontSize: 9,
  },
  compactIndexCol: {
    width: 17,
  },
  compactIndexCircle: {
    width: 17,
    height: 17,
  },
  compactIndexText: {
    fontSize: 8.5,
  },
  compactSpanCol: {
    width: 60,
    flexShrink: 0,
    overflow: 'hidden',
  },
  compactTimeText: {
    fontSize: 8.5,
  },
  compactSpeakerCol: {
    width: 64,
    maxWidth: 64,
    flexShrink: 0,
    overflow: 'hidden',
  },
  compactSpeakerBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    gap: 3,
  },
  compactSpeakerText: {
    fontSize: 8.5,
  },
  compactPlayCol: {
    width: 18,
  },
  compactPlayBtn: {
    width: 18,
    height: 18,
  },
  compactCueText: {
    fontSize: 10.5,
    lineHeight: 14,
  },
  dualOrigCol: {
    flex: 0.9,
    minWidth: 0,
    flexShrink: 1,
    overflow: 'hidden',
    paddingRight: 4,
    borderRightWidth: 1,
    borderRightColor: 'rgba(148, 163, 184, 0.25)',
  },
  dualTransCol: {
    flex: 1.1,
    minWidth: 0,
    flexShrink: 1,
    overflow: 'hidden',
    paddingLeft: 4,
  },
  cueRowSynced: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(37, 99, 235, 0.30)',
  },
  cueTimeActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
