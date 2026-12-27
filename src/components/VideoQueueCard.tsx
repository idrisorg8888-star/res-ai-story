import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Layers, Scissors, Trash2 } from 'lucide-react-native';
import { NeonGlassButton } from './NeonGlassButton';
import { RgbGlowCard, useAppTheme } from './ThemeContext';
import { sharedStyles as styles } from './theme';

export interface QueueVideoSummary {
  id: string;
  label: string;
  durationSec: number;
  width: number;
  height: number;
  status: string;
  stageText?: string;
  dubbedUri?: string;
}

interface VideoQueueCardProps {
  videos: QueueVideoSummary[];
  selectedId: string | null;
  hasSelectedVideo?: boolean;
  isSplitting?: boolean;
  splitProgress?: number;
  splitStage?: string;
  isBusy?: boolean;
  onSelectVideo: (video: QueueVideoSummary) => void;
  onSplitVideo?: (chunkMinutes: number) => void;
  onMergeAll?: () => void;
  onClearAll: () => void;
}

const CHUNK_OPTIONS = [1, 2, 3, 5] as const;

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function VideoQueueCard({
  videos,
  selectedId,
  hasSelectedVideo = false,
  isSplitting = false,
  splitProgress = 0,
  splitStage,
  isBusy = false,
  onSelectVideo,
  onSplitVideo,
  onMergeAll,
  onClearAll,
}: VideoQueueCardProps) {
  const { palette } = useAppTheme();
  const [chunkMinutes, setChunkMinutes] = useState<number>(2);

  return (
    <RgbGlowCard>
      <View style={styles.queueHeader}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          បញ្ជីវីដេអូ ({videos.length})
        </Text>
        {videos.length > 0 && (
          <TouchableOpacity onPress={onClearAll}>
            <Trash2 color="#F87171" size={18} />
          </TouchableOpacity>
        )}
      </View>

      {videos.map((v) => (
        <TouchableOpacity
          key={v.id}
          style={[
            styles.queueItem,
            { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
            selectedId === v.id && styles.queueItemActive,
          ]}
          onPress={() => onSelectVideo(v)}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.queueTitle, { color: palette.text }]} numberOfLines={1}>
              {v.label}
            </Text>
            <Text style={[styles.subLabel, { color: palette.textMuted }]}>
              {formatDuration(v.durationSec)} • {v.width}x{v.height} • {v.stageText || v.status}
            </Text>
          </View>
        </TouchableOpacity>
      ))}

      {(onSplitVideo || onMergeAll) && (
        <View style={localStyles.toolsSection}>
          <View style={localStyles.chunkHeader}>
            <Text style={[localStyles.chunkLabel, { color: palette.textMuted }]}>
              កាត់មួយកង់៖
            </Text>
            <View style={[localStyles.chunkRow, { backgroundColor: palette.surfaceAlt }]}>
              {CHUNK_OPTIONS.map((mins) => {
                const active = chunkMinutes === mins;
                return (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      localStyles.chunkPill,
                      active && { backgroundColor: palette.accent },
                    ]}
                    onPress={() => setChunkMinutes(mins)}
                  >
                    <Text
                      style={[
                        localStyles.chunkPillText,
                        { color: active ? '#FFFFFF' : palette.textMuted },
                      ]}
                    >
                      {mins} នាទី
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {isSplitting && (
            <View style={styles.progressBox}>
              <Text style={styles.progressText}>
                {splitStage || 'កំពុងកាត់វីដេអូ...'} ({splitProgress}%)
              </Text>
              <View style={[styles.progressTrack, { backgroundColor: palette.secondaryBtn }]}>
                <View style={[styles.progressFill, { width: `${splitProgress}%` }]} />
              </View>
            </View>
          )}

          <View style={styles.rowGap}>
            {onSplitVideo && (
              <NeonGlassButton
                variant="primary"
                disabled={!hasSelectedVideo || isBusy}
                onPress={() => onSplitVideo(chunkMinutes)}
              >
                <Scissors color="#FFF" size={16} />
                <Text style={styles.btnText}>កាត់វីដេអូកង់ៗ</Text>
              </NeonGlassButton>
            )}
            {onMergeAll && (
              <NeonGlassButton
                variant="accent"
                disabled={videos.length < 2 || isBusy}
                onPress={onMergeAll}
              >
                <Layers color="#FFF" size={16} />
                <Text style={styles.btnText}>ផ្គុំវីដេអូចូលគ្នា</Text>
              </NeonGlassButton>
            )}
          </View>
        </View>
      )}
    </RgbGlowCard>
  );
}

const localStyles = StyleSheet.create({
  toolsSection: {
    gap: 8,
    paddingTop: 4,
  },
  chunkHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chunkLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  chunkRow: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  chunkPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  chunkPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
