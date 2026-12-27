import React from 'react';
import { Text, View } from 'react-native';
import { Download, Film } from 'lucide-react-native';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

interface RenderControlsCardProps {
  isDubbing: boolean;
  dubbingProgress: number;
  dubbingStage?: string;
  hasDubbed?: boolean;
  onSaveToPhotos?: () => void;
  onStartDubbing: () => void;
}

export function RenderControlsCard({
  isDubbing,
  dubbingProgress,
  dubbingStage,
  hasDubbed = false,
  onSaveToPhotos,
  onStartDubbing,
}: RenderControlsCardProps) {
  const { palette } = useAppTheme();

  return (
    <RgbGlowCard>
      {isDubbing && (
        <View style={styles.progressBox}>
          <Text style={styles.progressText}>
            {dubbingStage} ({dubbingProgress}%)
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: palette.secondaryBtn }]}>
            <View style={[styles.progressFill, { width: `${dubbingProgress}%` }]} />
          </View>
        </View>
      )}

      <View style={styles.rowGap}>
        <NeonGlassButton
          variant="success"
          disabled={isDubbing}
          onPress={onStartDubbing}
        >
          <Film color="#FFF" size={18} />
          <Text style={styles.btnText}>Export Video</Text>
        </NeonGlassButton>

        {hasDubbed && onSaveToPhotos && (
          <NeonGlassButton
            variant="primary"
            disabled={isDubbing}
            onPress={onSaveToPhotos}
          >
            <Download color="#FFF" size={18} />
            <Text style={styles.btnText}>រក្សាទុក</Text>
          </NeonGlassButton>
        )}
      </View>
    </RgbGlowCard>
  );
}
