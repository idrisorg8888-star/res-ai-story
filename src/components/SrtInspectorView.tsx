import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ArrowLeft, CheckCircle2, FileText } from 'lucide-react-native';
import type { AlignedDialogueRow } from '@resaistory/core';
import {
  CharacterMappingCard,
  type CharacterMappingItem,
  type CueAudioStatusItem,
  type ResolvedTimelineCue,
} from './CharacterMappingCard';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface SrtInspectorViewProps {
  videoLabel?: string | null;
  scriptSrt: string;
  activeSpeakers: Array<{ entry: CharacterMappingItem; count: number }>;
  resolvedCues: ResolvedTimelineCue[];
  alignedRows: AlignedDialogueRow[];
  cueAudioMap: Record<number, CueAudioStatusItem>;
  activeCueIndex?: number | null;
  contextSummary?: string;
  sceneType?: string;
  onChangeScriptSrt: (txt: string) => void;
  onUpdateCharacter: (speaker: string, patch: Partial<CharacterMappingItem>) => void;
  onCycleCueSpeaker: (cueIndex: number, currentSpeaker: string) => void;
  onSeekToMs?: (ms: number) => void;
  onPlayCueAudio: (audioUri: string) => void;
  onCloseToMain: () => void;
}

export function SrtInspectorView({
  videoLabel,
  scriptSrt,
  activeSpeakers,
  resolvedCues,
  alignedRows,
  cueAudioMap,
  activeCueIndex,
  contextSummary,
  sceneType,
  onChangeScriptSrt,
  onUpdateCharacter,
  onCycleCueSpeaker,
  onSeekToMs,
  onPlayCueAudio,
  onCloseToMain,
}: SrtInspectorViewProps) {
  const { palette } = useAppTheme();

  return (
    <View style={localStyles.wrap}>
      <RgbGlowCard>
        <View style={styles.cardHeaderRow}>
          <View style={styles.titleIconRow}>
            <FileText color="#38BDF8" size={18} />
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              ត្រួតពិនិត្យ SRT ({alignedRows.length} ឃ្លា)
            </Text>
          </View>
          <TouchableOpacity
            style={[localStyles.backPill, { backgroundColor: palette.accent }]}
            onPress={onCloseToMain}
          >
            <ArrowLeft color="#FFFFFF" size={14} />
            <Text style={localStyles.backPillText}>ផ្ទាំងដើម</Text>
          </TouchableOpacity>
        </View>

        <View style={localStyles.metaRow}>
          <CheckCircle2 color="#34D399" size={14} />
          <Text style={[localStyles.metaText, { color: palette.textMuted }]} numberOfLines={1}>
            {videoLabel ? `វីដេអូ៖ ${videoLabel}` : 'ត្រួតពិនិត្យភាពត្រឹមត្រូវនៃ Timestamp, តួអង្គ និងការបកប្រែ'}
          </Text>
        </View>

        <Text style={[styles.label, { color: palette.text }]}>
          បកប្រែ Translate (SRT ខ្មែរស្អាត)
        </Text>
        <TextInput
          style={[
            styles.input,
            localStyles.inspectorArea,
            {
              backgroundColor: palette.surfaceAlt,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
          multiline
          placeholder="អត្ថបទបកប្រែ SRT ជាភាសាខ្មែរ..."
          placeholderTextColor={palette.textMuted}
          value={scriptSrt}
          onChangeText={onChangeScriptSrt}
        />

        <NeonGlassButton variant="primary" onPress={onCloseToMain}>
          <ArrowLeft color="#FFFFFF" size={16} />
          <Text style={styles.btnText}>រួចរាល់ — ត្រឡប់ទៅផ្ទាំងដើម</Text>
        </NeonGlassButton>
      </RgbGlowCard>

      <CharacterMappingCard
        activeSpeakers={activeSpeakers}
        resolvedCues={resolvedCues}
        alignedRows={alignedRows}
        cueAudioMap={cueAudioMap}
        activeCueIndex={activeCueIndex}
        contextSummary={contextSummary}
        sceneType={sceneType}
        onUpdateCharacter={onUpdateCharacter}
        onCycleCueSpeaker={onCycleCueSpeaker}
        onSeekToMs={onSeekToMs}
        onPlayCueAudio={onPlayCueAudio}
      />
    </View>
  );
}

const localStyles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 12,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  backPillText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 11,
    flex: 1,
  },
  inspectorArea: {
    minHeight: 110,
    maxHeight: 200,
    textAlignVertical: 'top',
  },
});
