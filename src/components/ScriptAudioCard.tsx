import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { ClipboardPaste, Mic } from 'lucide-react-native';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface ScriptAudioCardProps {
  scriptSrt: string;
  cueCount: number;
  generatedAudioCount: number;
  isGeneratingAudio: boolean;
  audioGenProgress: number;
  audioGenStage: string;
  onChangeScriptSrt: (text: string) => void;
  onPasteScriptSrt: () => void;
  onGenerateAudio: () => void;
}

export function ScriptAudioCard({
  scriptSrt,
  cueCount,
  generatedAudioCount,
  isGeneratingAudio,
  audioGenProgress,
  audioGenStage,
  onChangeScriptSrt,
  onPasteScriptSrt,
  onGenerateAudio,
}: ScriptAudioCardProps) {
  const { palette } = useAppTheme();
  const secText = palette.mode === 'light' ? '#0F172A' : '#E2E8F0';

  return (
    <RgbGlowCard>
      <View style={styles.rowGap}>
        <NeonGlassButton variant="secondary" onPress={onPasteScriptSrt}>
          <ClipboardPaste color={secText} size={16} />
          <Text style={[styles.btnText, { color: secText }]}>Paste SRT</Text>
        </NeonGlassButton>
        <NeonGlassButton
          variant="accent"
          disabled={isGeneratingAudio || cueCount === 0}
          onPress={onGenerateAudio}
        >
          {isGeneratingAudio ? (
            <ActivityIndicator color="#FFF" size="small" />
          ) : (
            <Mic color="#FFF" size={16} />
          )}
          <Text style={styles.btnText}>
            {isGeneratingAudio ? 'កំពុងបង្កើត...' : 'Generate Audio'}
          </Text>
        </NeonGlassButton>
      </View>

      {(isGeneratingAudio || audioGenStage !== '') && (
        <View style={styles.progressBox}>
          <Text style={styles.progressText}>
            {audioGenStage} ({generatedAudioCount}/{cueCount})
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: palette.secondaryBtn }]}>
            <View style={[styles.progressFill, { width: `${audioGenProgress}%` }]} />
          </View>
        </View>
      )}
    </RgbGlowCard>
  );
}
