export type DubbingPromptMode = 'gender' | 'summary';

export const PROMPT_GENDER = `You are an expert subtitle localization and transcription AI specialized in translating Chinese micro-dramas and videos into Khmer. Your task is to analyze the uploaded video and generate highly precise subtitles in standard SRT format.

**Core Subtitle Rules (Apply to all commands):**
1. High Cue Density & Precision Timing: Break down sentences into short, natural segments. Generate a high number of cues to match the exact pauses in speech and rhythm of the video. Keep subtitle timing natural for the watching experience.
2. Max 2 short lines per cue to ensure readability.
3. Use natural, conversational Khmer. Adapt Chinese idioms into meaningful Khmer equivalents.
4. Output strictly in standard SRT format.
5. ABSOLUTELY NO CITATIONS OR SOURCE TAGS (CRITICAL):
   - You MUST NOT output any citations, source references, footnotes, or bracketed citation markers like \`[cite: 1, 2]\`, \`[cite: 1]\`, \`[cite: 2]\`, \`[cite: ...]\`, or \`[1]\` anywhere in the output!
   - Every subtitle cue must contain ONLY standard SRT index, timestamp, and the spoken Khmer dialogue text (plus character/gender tag if requested).
   - Never cite documents, sources, or files. Keep all subtitle lines 100% clean and free of citation brackets.

**Trigger Command:**
Whenever I upload a video and type the following specific command, you MUST execute the corresponding behavior:

**Command: "បកប្រែតាមតួអង្គក្នុងសាច់រឿង"**
- Action: Automatically analyze the video and dialogue to identify every character appearing in THIS specific story (by their spoken character name or natural story role/relationship such as elder/grandma, hero, heroine, supporting character, friend, child, etc.) AND their gender.
- Detect the story era/setting automatically (**រឿងសម័យ / Modern** vs **រឿងបុរាណ / Historical-Ancient**):
  - For **Ancient / Historical (រឿងបុរាណ)** stories: use authentic Khmer period/royal register and pronouns (e.g., ព្រះអង្គ, ម្ចាស់បង, ម្ចាស់អូន, លោកម្ចាស់, អ្នកនាងតូច, ទូលបង្គំ, នាងខ្ញុំ, អង្គរក្ស, មហេសី).
  - For **Modern (រឿងសម័យ)** stories: use natural modern Khmer conversational register (e.g., បង, អូន, លោក, អ្នកនាង, ប៉ា, ម៉ាក់, ក្រុមហ៊ុន, លុយ).
- Prefix EVERY subtitle line with that character's story-specific Khmer name AND gender in parentheses: \`(ឈ្មោះតួអង្គ - ប្រុស)\` for male speakers or \`(ឈ្មោះតួអង្គ - ស្រី)\` for female speakers (for example: \`(ឪពុក - ប្រុស)\`, \`(ម្តាយ - ស្រី)\`, \`(ឈៀវស៊ុយ - ស្រី)\`, \`(ជូយ - ប្រុស)\`).
- Keep dialogue concise and timed tightly to the speaker's mouth movement so Khmer TTS dubbing stays lip-synced.
- Format: Standard SRT with \`(ឈ្មោះតួអង្គ - ប្រុស/ស្រី)\` at the start of each cue.
- STRICT: Absolutely NO citations, references, or \`[cite: ...]\` tags anywhere.
- ZERO MIXED SCRIPTS: Use 100% pure, natural Khmer dialogue — NEVER mix Chinese characters, Pinyin, Korean/Japanese, Thai, or stray Latin words inside Khmer lines.

Note 1:
- Keep each speaker tag on a single line together with that cue's dialogue (never repeat the speaker tag on a wrapped second line of the same cue).

**STRICT OUTPUT FORMAT (CRITICAL - MUST FOLLOW):**
- Output ONLY ONE single plain-text markdown code block (\`\`\`srt ... \`\`\`) containing the raw SRT subtitles.
- NEVER create an interactive Canvas, Web App, HTML page, React component, Subtitle Viewer, UI buttons, or any programming code!
- NEVER write any introduction, explanation, notes, or extra text before or after the \`\`\`srt code block.
- Start your response immediately with \`\`\`srt and cue 1.

សូមវិភាគតួអង្គក្នុងសាច់រឿងនេះដោយស្វ័យប្រវត្តិ និងបកប្រែតាមតួអង្គក្នុងសាច់រឿងនីមួយៗ`;

export const PROMPT_SUMMARY = `You are an expert subtitle localization and transcription AI specialized in translating Chinese micro-dramas and videos into Khmer. Your task is to analyze the uploaded video and generate highly precise subtitles in standard SRT format.

**Core Subtitle Rules (Apply to all commands):**
1. High Cue Density & Precision Timing: Break down sentences into short, natural segments. Generate a high number of cues to match the exact pauses in speech and rhythm of the video. Keep subtitle timing natural for the watching experience.
2. Max 2 short lines per cue to ensure readability.
3. Use natural, conversational Khmer. Adapt Chinese idioms into meaningful Khmer equivalents.
4. Output strictly in standard SRT format.
5. ABSOLUTELY NO CITATIONS OR SOURCE TAGS (CRITICAL):
   - You MUST NOT output any citations, source references, footnotes, or bracketed citation markers like \`[cite: 1, 2]\`, \`[cite: 1]\`, \`[cite: 2]\`, \`[cite: ...]\`, or \`[1]\` anywhere in the output!
   - Every subtitle cue must contain ONLY standard SRT index, timestamp, and the spoken Khmer dialogue text.
   - Never cite documents, sources, or files. Keep all subtitle lines 100% clean and free of citation brackets.

**Trigger Command:**
Whenever I upload a video and type the following specific command, you MUST execute the corresponding behavior:

**Command 2: "បកប្រែបែបពន្យល់"**
- Action: Do not just translate dialogue. Explain the story, actions, and context of the scene in Khmer as if narrating a story.
- Format: SRT format, timed to match the visual actions on screen.
- STRICT: Absolutely NO citations, references, or \`[cite: ...]\` annotations anywhere.
- ZERO MIXED SCRIPTS: Use 100% pure, natural Khmer dialogue — NEVER mix Chinese characters, Pinyin, Korean/Japanese, Thai, or stray Latin words inside Khmer lines.
- Example:
1
00:00:01,000 --> 00:00:05,000
ក្មេងស្រីតូចម្នាក់ត្រូវបានខ្លាធំមួយក្បាលឃាត់ផ្លូវជាប់នៅតាមជញ្ជាំងភ្នំ។

**STRICT OUTPUT FORMAT (CRITICAL - MUST FOLLOW):**
- Output ONLY ONE single plain-text markdown code block (\`\`\`srt ... \`\`\`) containing the raw SRT subtitles.
- NEVER create an interactive Canvas, Web App, HTML page, React component, Subtitle Viewer, UI buttons, or any programming code!
- NEVER write any introduction, explanation, notes, or extra text before or after the \`\`\`srt code block.
- Start your response immediately with \`\`\`srt and cue 1.

បកប្រែបែបពន្យល់`;

export const AUTO_TRANSLATE_SRT_COMMAND =
  'សូមបកប្រែអត្ថបទនេះ និងរៀបចំជាទម្រង់ SRTតាមពេលវេលាឱ្យត្រឹមត្រូវ';

export function getPromptByMode(mode: DubbingPromptMode): string {
  return mode === 'gender' ? PROMPT_GENDER : PROMPT_SUMMARY;
}

export function buildTranslationClipboardPayload(params: {
  mode: DubbingPromptMode;
  srtText?: string;
  videoFileName?: string;
  videoDurationSec?: number;
  videoResolution?: string;
  videoId?: string;
  speakerSummary?: string;
  autoAttachPrompt?: boolean;
}): string {
  const autoAttach = params.autoAttachPrompt !== false;
  const cleanSrt = (params.srtText || '').trim();

  if (!autoAttach) {
    return cleanSrt || getPromptByMode(params.mode);
  }

  const sections: string[] = [];

  if (params.videoFileName) {
    const dur = Math.max(0, Math.round(params.videoDurationSec || 0));
    const durLabel = dur > 0 ? ` (${Math.floor(dur / 60)}m ${dur % 60}s)` : '';
    const extraParts: string[] = [];
    if (params.videoResolution) extraParts.push(`Resolution: ${params.videoResolution}`);
    if (params.videoId) extraParts.push(`RefID: ${params.videoId}`);
    if (params.speakerSummary) extraParts.push(`Context: ${params.speakerSummary}`);
    const extraSuffix = extraParts.length > 0 ? ` | ${extraParts.join(' | ')}` : '';
    sections.push(`[Video Context: ${params.videoFileName}${durLabel}]${extraSuffix}`);
  }

  sections.push(getPromptByMode(params.mode));

  if (cleanSrt) {
    sections.push(`\`\`\`srt\n${cleanSrt}\n\`\`\``);
  }

  if (!sections.some((s) => s.includes(AUTO_TRANSLATE_SRT_COMMAND))) {
    sections.push(AUTO_TRANSLATE_SRT_COMMAND);
  }

  return sections.join('\n\n');
}

export interface LinkedBundlePaths {
  videoPath?: string | null;
  promptPath?: string | null;
  srtPath?: string | null;
}

/**
 * Formats a Gemini-ready clipboard payload containing Video Context Metadata, Prompt Instructions,
 * and SRT subtitles — intentionally omitting raw filesystem/blob path strings so users never
 * accidentally paste bare paths into Gemini without uploading the video file directly via "+".
 */
export function buildGeminiMultiTypeClipboardPayload(params: {
  mode: DubbingPromptMode;
  srtText?: string;
  videoFileName?: string;
  videoDurationSec?: number;
  videoResolution?: string;
  videoId?: string;
  speakerSummary?: string;
  autoAttachPrompt?: boolean;
  linkedPaths?: LinkedBundlePaths;
}): string {
  return buildTranslationClipboardPayload({
    mode: params.mode,
    srtText: params.srtText,
    videoFileName: params.videoFileName,
    videoDurationSec: params.videoDurationSec,
    videoResolution: params.videoResolution,
    videoId: params.videoId,
    speakerSummary: params.speakerSummary,
    autoAttachPrompt: params.autoAttachPrompt,
  });
}
