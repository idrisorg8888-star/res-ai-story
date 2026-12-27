export type VideoStatus = 'ready' | 'transcoding' | 'dubbing' | 'done' | 'splitting' | 'error';

export interface VideoQueueItem {
  id: string;
  uri: string;
  fileName: string;
  label: string;
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
  sizeBytes?: number;
  status: VideoStatus;
  progress: number;
  stageText?: string;
  dubbedUri?: string;
  errorText?: string;
  transcriptSrt?: string;
  scriptSrt?: string;
  sttStatusText?: string;
  contextSummary?: string;
}

export interface CharacterMappingEntry {
  speaker: string;
  voice: string;
  rateOffsetPct: number;
}

export interface CueAudioState {
  status: 'idle' | 'generating' | 'done' | 'error';
  audioUri?: string;
  error?: string;
}
