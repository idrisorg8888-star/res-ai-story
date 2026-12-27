import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ClipboardPaste, Copy, FileText, Link2, Settings, Sparkles } from 'lucide-react-native';
import type { DubbingPromptMode } from '@resaistory/core';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface TranscriptCardProps {
  promptMode: DubbingPromptMode;
  transcriptSrt: string;
  autoAttachPrompt: boolean;
  boundVideoLabel?: string | null;
  sttProvider?: 'auto' | 'gemini' | 'whisper';
  sttApiKey?: string;
  isTranscribing?: boolean;
  sttStatusText?: string;
  onChangePromptMode: (mode: DubbingPromptMode) => void;
  onChangeTranscript: (text: string) => void;
  onToggleAutoAttach: (val: boolean) => void;
  onUpdateSttConfig?: (cfg: { provider: 'auto' | 'gemini' | 'whisper'; apiKey: string }) => void;
  onTriggerTranscribe?: () => void;
  onSelectionChange?: (selection: { start: number; end: number }) => void;
  onBuildCopyPayload?: (selectedText?: string) => string;
  onImportSrtFile: () => void;
  onCopyTranscribe: () => void;
  onPasteTranscript: () => void;
}

export function TranscriptCard({
  promptMode,
  transcriptSrt,
  autoAttachPrompt,
  boundVideoLabel,
  sttProvider = 'auto',
  sttApiKey = '',
  isTranscribing = false,
  sttStatusText = '',
  onChangePromptMode,
  onChangeTranscript,
  onToggleAutoAttach,
  onUpdateSttConfig,
  onTriggerTranscribe,
  onSelectionChange,
  onBuildCopyPayload,
  onImportSrtFile,
  onCopyTranscribe,
  onPasteTranscript,
}: TranscriptCardProps) {
  const { palette } = useAppTheme();
  const [showSttPanel, setShowSttPanel] = useState(false);
  const secText = palette.mode === 'light' ? '#0F172A' : '#E2E8F0';

  const webCopyProps =
    Platform.OS === 'web'
      ? ({
          onCopy: (e: {
            preventDefault?: () => void;
            clipboardData?: { setData: (type: string, data: string) => void };
          }) => {
            if (!autoAttachPrompt || !onBuildCopyPayload) return;
            const win = (globalThis as unknown as {
              getSelection?: () => { toString: () => string } | null;
            }).getSelection?.();
            const selText = win ? win.toString() : '';
            const payload = onBuildCopyPayload(selText || undefined);
            if (e.clipboardData && payload) {
              e.preventDefault?.();
              e.clipboardData.setData('text/plain', payload);
            }
          },
        } as Record<string, unknown>)
      : {};

  return (
    <RgbGlowCard webProps={webCopyProps}>
      <View style={styles.cardHeaderRow}>
        <View style={styles.titleIconRow}>
          <FileText color="#38BDF8" size={17} />
          <Text style={[styles.sectionTitle, { color: palette.text }]}>១. Transcript (SRT)</Text>
        </View>
        <View style={localStyles.headerActions}>
          <TouchableOpacity
            style={[styles.pillBtn, { backgroundColor: palette.secondaryBtn }]}
            onPress={() => setShowSttPanel((p) => !p)}
          >
            <Settings color="#38BDF8" size={13} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.pillBtn, { backgroundColor: palette.secondaryBtn }]}
            onPress={onImportSrtFile}
          >
            <Text style={styles.pillBtnText}>បើក File .SRT</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Collapsible STT Configuration (Whisper / Gemini Audio) */}
      {showSttPanel && onUpdateSttConfig && (
        <View
          style={[
            localStyles.sttBox,
            { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
          ]}
        >
          <Text style={[localStyles.autoLabel, { color: palette.text }]}>
            Speech-to-Text API (Auto Audio Extract → SRT)
          </Text>
          <View style={localStyles.providerRow}>
            {(['auto', 'gemini', 'whisper'] as const).map((prov) => (
              <TouchableOpacity
                key={prov}
                style={[
                  localStyles.provChip,
                  { backgroundColor: palette.secondaryBtn },
                  sttProvider === prov && { backgroundColor: palette.accent },
                ]}
                onPress={() => onUpdateSttConfig({ provider: prov, apiKey: sttApiKey })}
              >
                <Text
                  style={[
                    localStyles.provText,
                    { color: sttProvider === prov ? '#FFFFFF' : secText },
                  ]}
                >
                  {prov.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
            placeholder="បញ្ចូល Whisper (sk-...) ឬ Gemini (AIza...) Key"
            placeholderTextColor={palette.textMuted}
            secureTextEntry
            value={sttApiKey}
            onChangeText={(k) => onUpdateSttConfig({ provider: sttProvider, apiKey: k })}
          />
        </View>
      )}

      {/* Video-to-SRT Context Preservation Badge + Auto-Extract STT status */}
      <View
        style={[
          localStyles.contextBar,
          { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
        ]}
      >
        <Link2 color="#38BDF8" size={14} />
        <Text style={[localStyles.contextText, { color: palette.textMuted }]} numberOfLines={1}>
          {boundVideoLabel
            ? `ភ្ជាប់វីដេអូ៖ ${boundVideoLabel}`
            : 'មិនទាន់ជ្រើសវីដេអូ — សូមជ្រើសវីដេអូដើម្បីភ្ជាប់ Context'}
        </Text>
        {onTriggerTranscribe && (
          <TouchableOpacity
            style={[
              localStyles.sttTriggerBtn,
              { backgroundColor: palette.accent },
              isTranscribing && styles.disabledBtn,
            ]}
            disabled={isTranscribing}
            onPress={onTriggerTranscribe}
          >
            {isTranscribing ? (
              <ActivityIndicator color="#FFF" size="small" />
            ) : (
              <Sparkles color="#FFF" size={12} />
            )}
            <Text style={localStyles.sttTriggerText}>
              {isTranscribing ? 'STT...' : 'Auto SRT'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {!!sttStatusText && (
        <Text style={[localStyles.sttStatus, { color: '#38BDF8' }]}>{sttStatusText}</Text>
      )}

      <View style={[styles.segmentRow, { backgroundColor: palette.surfaceAlt }]}>
        <TouchableOpacity
          style={[styles.segBtn, promptMode === 'gender' && { backgroundColor: palette.accent }]}
          onPress={() => onChangePromptMode('gender')}
        >
          <Text
            style={[
              styles.segText,
              { color: promptMode === 'gender' ? '#FFFFFF' : palette.textMuted },
            ]}
          >
            តាមតួអង្គក្នុងរឿង
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segBtn, promptMode === 'summary' && { backgroundColor: palette.accent }]}
          onPress={() => onChangePromptMode('summary')}
        >
          <Text
            style={[
              styles.segText,
              { color: promptMode === 'summary' ? '#FFFFFF' : palette.textMuted },
            ]}
          >
            បកប្រែបែបពន្យល់
          </Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={[
          styles.input,
          styles.srtArea,
          {
            backgroundColor: palette.surfaceAlt,
            borderColor: palette.border,
            color: palette.text,
          },
        ]}
        multiline
        placeholder="អត្ថបទ SRT (Transcript) នឹងបង្ហាញដោយស្វ័យប្រវត្តិក្រោយទម្លាក់វីដេអូ..."
        placeholderTextColor={palette.textMuted}
        value={transcriptSrt}
        onChangeText={onChangeTranscript}
        onSelectionChange={(e) => onSelectionChange?.(e.nativeEvent.selection)}
      />

      <View style={localStyles.autoRow}>
        <View style={{ flex: 1 }}>
          <Text style={[localStyles.autoLabel, { color: palette.text }]}>
            Auto-Attach Prompt ពេល Copy SRT
          </Text>
          <Text style={[localStyles.autoSub, { color: palette.textMuted }]}>
            ភ្ជាប់ឃ្លា «សូមបកប្រែអត្ថបទនេះ និងរៀបចំជាទម្រង់ SRTតាមពេលវេលាឱ្យត្រឹមត្រូវ» ដោយស្វ័យប្រវត្តិ
          </Text>
        </View>
        <Switch value={autoAttachPrompt} onValueChange={onToggleAutoAttach} />
      </View>

      <View style={styles.rowGap}>
        <NeonGlassButton variant="primary" onPress={onCopyTranscribe}>
          <Copy color="#FFF" size={16} />
          <Text style={styles.btnText}>Copy Transcribe</Text>
        </NeonGlassButton>
        <NeonGlassButton variant="secondary" onPress={onPasteTranscript}>
          <ClipboardPaste color={secText} size={15} />
          <Text style={[styles.btnText, { color: secText }]}>Paste Transcript</Text>
        </NeonGlassButton>
      </View>
    </RgbGlowCard>
  );
}

const localStyles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sttBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  providerRow: {
    flexDirection: 'row',
    gap: 6,
  },
  provChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 7,
    alignItems: 'center',
  },
  provText: { fontSize: 11, fontWeight: '700' },
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  contextText: {
    fontSize: 11.5,
    fontWeight: '600',
    flex: 1,
  },
  sttTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sttTriggerText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  sttStatus: { fontSize: 11.5, fontWeight: '600' },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  autoLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  autoSub: {
    fontSize: 10.5,
    marginTop: 2,
  },
});
