export const VOICE_MALE = 'km-KH-PisethNeural';
export const VOICE_FEMALE = 'km-KH-SreymomNeural';

export type SpeakerGender = 'male' | 'female';

export interface SrtCue {
  index: number;
  startMs: number;
  endMs: number;
  gender: SpeakerGender;
  speaker: string;
  voice: string;
  text: string;
}

export interface AlignedDialogueRow {
  cue: SrtCue;
  voice: string;
  originalText: string;
  translatedText: string;
  hasTranslation: boolean;
}

const FOREIGN_SCRIPTS_RE =
  /[\u4E00-\u9FFF\u3400-\u4DBF\u3000-\u303F\u3040-\u30FF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F\u0E00-\u0EFF\u0400-\u04FF\u0600-\u06FF\uFF00-\uFFEF]/g;
const PINYIN_TONE_RE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/g;

/**
 * Removes mixed foreign scripts, Pinyin tone marks, HTML tags, and stray Latin words
 * inside Khmer translation lines so translated dialogue remains pure and clean.
 */
export function cleanMixedScriptTranslation(rawText: string): string {
  let text = String(rawText || '')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~#♪♫🎵🎶]/g, ' ')
    .replace(FOREIGN_SCRIPTS_RE, ' ')
    .replace(PINYIN_TONE_RE, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ');

  const hasKhmer = /[\u1780-\u17FF]/.test(text);
  if (hasKhmer) {
    // Strip stray mixed Latin annotations/words inside a Khmer sentence while keeping Khmer + numerals + punctuation
    text = text
      .replace(/\(\s*[A-Za-z][^)]*\)/g, ' ')
      .replace(/\[\s*[A-Za-z][^\]]*\]/g, ' ')
      .replace(/[A-Za-z]+/g, ' ');
  }

  return text
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FEMALE_TAG_RE = /(?:^|\s)(?:\(\s*(?:ស្រី|female)\s*\)|\[\s*(?:ស្រី|female)\s*\]|(?:ស្រី|female)\s*:)\s*/i;
const MALE_TAG_RE = /(?:^|\s)(?:\(\s*(?:ប្រុស|male)\s*\)|\[\s*(?:ប្រុស|male)\s*\]|(?:ប្រុស|male)\s*:)\s*/i;
const STRIP_GENDER_RE = /(?:\(\s*(?:ប្រុស|ស្រី|male|female)\s*\)|\[\s*(?:ប្រុស|ស្រី|male|female)\s*\]|(?:^|\s)(?:ប្រុស|ស្រី|male|female)\s*:)\s*/gi;
const CUSTOM_TAG_START_RE = /^\s*(?:\(([^()]{1,28})\)|\[([^\[\]]{1,28})\]|([^\s:]{1,24})\s*:)\s*/;

export function normalizeFullwidth(str: string): string {
  return str
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/［/g, '[')
    .replace(/］/g, ']')
    .replace(/：/g, ':')
    .replace(/\u200B/g, '');
}

export function stripCitations(str: string): string {
  return str
    .replace(/\[cite:[^\]]*\]/gi, '')
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, '')
    .replace(/【[^】]*】/g, '');
}

export function parseTimestampMs(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    const s = parseFloat(parts[2]) || 0;
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10) || 0;
    const s = parseFloat(parts[1]) || 0;
    return Math.round((m * 60 + s) * 1000);
  }
  return Number.NaN;
}

export function formatTimestampSrt(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3600000);
  const m = Math.floor((clamped % 3600000) / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const rem = clamped % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
}

export function parseSrt(rawInput: string): SrtCue[] {
  return parseSrtInternal(rawInput, { stripForeignScripts: true });
}

/**
 * Parses original source-language SRT transcripts (Chinese, Korean, Thai, English, etc.)
 * without stripping original foreign characters, for aligned Transcript <-> Translate display.
 */
export function parseRawTranscriptCues(rawInput: string): SrtCue[] {
  return parseSrtInternal(rawInput, { stripForeignScripts: false });
}

function parseSrtInternal(
  rawInput: string,
  options: { stripForeignScripts: boolean }
): SrtCue[] {
  if (!rawInput || typeof rawInput !== 'string') return [];

  let text = rawInput.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const fenceMatch = text.match(/```(?:srt|subrip|text)?\s*\n([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1];
  } else {
    text = text.replace(/^```(?:srt|subrip|text)?\s*$/gim, '');
  }

  text = normalizeFullwidth(text);

  const blocks = text.split(/\n{2,}/);
  const cues: SrtCue[] = [];
  const tsRegex = /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    let tsLineIdx = -1;
    let tsMatch: RegExpMatchArray | null = null;
    for (let i = 0; i < Math.min(lines.length, 3); i++) {
      const m = lines[i].match(tsRegex);
      if (m) {
        tsLineIdx = i;
        tsMatch = m;
        break;
      }
    }
    if (tsLineIdx === -1 || !tsMatch) continue;

    const startMs = parseTimestampMs(tsMatch[1]);
    const endMs = parseTimestampMs(tsMatch[2]);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;

    const dialogueLines = lines.slice(tsLineIdx + 1);
    const joinedRaw = dialogueLines.join(' ');

    let gender: SpeakerGender = 'male';
    let speaker = 'អ្នកនិទាន';

    if (FEMALE_TAG_RE.test(joinedRaw)) {
      gender = 'female';
      speaker = 'ស្រី';
    } else if (MALE_TAG_RE.test(joinedRaw)) {
      gender = 'male';
      speaker = 'ប្រុស';
    } else {
      const firstLineClean = stripCitations(dialogueLines[0] || '');
      const customMatch = firstLineClean.match(CUSTOM_TAG_START_RE);
      if (customMatch) {
        const rawTag = (customMatch[1] || customMatch[2] || customMatch[3] || '').trim();
        if (rawTag && !/^\d+$/.test(rawTag)) {
          const hasExplicitFemale = /(?:^|[\s\-\/|])(?:ស្រី|female|f)(?:$|[\s\-\/|])/i.test(rawTag);
          const hasExplicitMale = /(?:^|[\s\-\/|])(?:ប្រុស|male|m)(?:$|[\s\-\/|])/i.test(rawTag);
          const cleanSpeaker = rawTag
            .replace(/\s*[-–/|]\s*(?:ប្រុស|ស្រី|male|female)\s*$/i, '')
            .trim();
          speaker = cleanSpeaker || rawTag;
          if (hasExplicitFemale) {
            gender = 'female';
          } else if (hasExplicitMale) {
            gender = 'male';
          } else if (
            /ស្រី|ម៉ាក់|ម្តាយ|ម៉ែ|យាយ|លោកយាយ|មីង|នាង|កូនស្រី|បងស្រី|ប្អូនស្រី|ព្រះនាង|ម្ចាស់ក្សត្រី|ប្រពន្ធ|កញ្ញា|លោកស្រី|ជំទាវ|ម្ចាស់ស្រី|អ្នកនាង|មាតា|បុត្រី|មហេសី|ស្នំ|ស្រ្តី|female|mom|mother|grandma|girl|woman|queen|sister|wife|princess|lady|madam/i.test(
              rawTag
            )
          ) {
            gender = 'female';
          } else if (
            /ប្រុស|ប៉ា|ឪពុក|ពុក|តា|លោកតា|ពូ|អ៊ំប្រុស|កូនប្រុស|បងប្រុស|ប្អូនប្រុស|ព្រះអង្គ|ម្ចាស់បង|ប្តី|ស្វាមី|លោកប្រុស|លោកម្ចាស់|បុត្រា|អង្គរក្ស|male|dad|father|grandpa|boy|man|king|prince|brother|husband/i.test(
              rawTag
            )
          ) {
            gender = 'male';
          } else if (/នាងខ្ញុំ|ខ្ញុំស្រី|ម៉ាក់|ម្តាយ|បងស្រី|ប្អូនស្រី/.test(joinedRaw)) {
            gender = 'female';
          }
        }
      } else if (/នាងខ្ញុំ|ខ្ញុំស្រី/.test(joinedRaw)) {
        gender = 'female';
      }
    }

    const cleanedLines = dialogueLines
      .map((line, idx) => {
        let out = stripCitations(line).replace(STRIP_GENDER_RE, ' ').trim();
        if (idx === 0 && speaker !== 'អ្នកនិទាន' && speaker !== 'ប្រុស' && speaker !== 'ស្រី') {
          out = out.replace(CUSTOM_TAG_START_RE, '').trim();
        }
        return out;
      })
      .filter(Boolean);

    const joinedCleaned = cleanedLines.join(' ');
    const spokenText = options.stripForeignScripts
      ? cleanMixedScriptTranslation(joinedCleaned)
      : joinedCleaned
          .replace(/<[^>]+>/g, '')
          .replace(/[*_`~#♪♫🎵🎶]/g, ' ')
          .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

    const wellFormedFn = (spokenText as unknown as { toWellFormed?: () => string }).toWellFormed;
    const safeText = typeof wellFormedFn === 'function'
      ? wellFormedFn.call(spokenText).replace(/\uFFFD/g, '')
      : spokenText.replace(/[\uD800-\uDFFF]/g, '');

    if (!safeText || safeText.trim().length === 0) continue;
    if (options.stripForeignScripts && !/[\u1780-\u17FFA-Za-z0-9០-៩]/.test(safeText)) continue;

    cues.push({
      index: cues.length + 1,
      startMs,
      endMs,
      gender,
      speaker,
      voice: gender === 'female' ? VOICE_FEMALE : VOICE_MALE,
      text: safeText,
    });
  }

  cues.sort((a, b) => a.startMs - b.startMs);
  cues.forEach((c, idx) => {
    c.index = idx + 1;
  });

  return cues;
}

export function findActiveCueAtMs(cues: SrtCue[], currentMs: number): SrtCue | null {
  if (!cues || cues.length === 0 || currentMs < 0) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (currentMs < cue.startMs) {
      hi = mid - 1;
    } else if (currentMs > cue.endMs) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}

export function exportCuesToSrt(cues: SrtCue[], includeSpeakerTag = false): string {
  return cues
    .map((cue, idx) => {
      const line = includeSpeakerTag && cue.speaker ? `(${cue.speaker}) ${cue.text}` : cue.text;
      return `${idx + 1}\n${formatTimestampSrt(cue.startMs)} --> ${formatTimestampSrt(cue.endMs)}\n${line}`;
    })
    .join('\n\n');
}

/**
 * Aligns original Transcript cues with clean translated cues row-by-row using exact index
 * or timestamp overlap, preserving speaker identity across both columns.
 */
export function alignTranscriptAndTranslation(
  transcriptRawSrt: string,
  resolvedTranslatedCues: Array<{ cue: SrtCue; voice: string }>
): AlignedDialogueRow[] {
  const origCues = parseRawTranscriptCues(transcriptRawSrt);

  if (resolvedTranslatedCues.length === 0) {
    return origCues.map((orig) => ({
      cue: orig,
      voice: orig.voice,
      originalText: orig.text,
      translatedText: '',
      hasTranslation: false,
    }));
  }

  return resolvedTranslatedCues.map(({ cue, voice }, idx) => {
    let matchedOrig: SrtCue | null = null;
    if (origCues.length > 0) {
      if (origCues.length === resolvedTranslatedCues.length && origCues[idx]) {
        matchedOrig = origCues[idx];
      } else {
        let bestScore = -1;
        for (const candidate of origCues) {
          const overlap =
            Math.min(cue.endMs, candidate.endMs) - Math.max(cue.startMs, candidate.startMs);
          if (overlap > bestScore) {
            bestScore = overlap;
            matchedOrig = candidate;
          }
        }
        if (bestScore <= 0) {
          let nearestDist = 1500;
          for (const candidate of origCues) {
            const dist = Math.abs(cue.startMs - candidate.startMs);
            if (dist < nearestDist) {
              nearestDist = dist;
              matchedOrig = candidate;
            }
          }
        }
      }
    }

    const resolvedSpeaker =
      cue.speaker !== 'អ្នកនិទាន' || !matchedOrig?.speaker
        ? cue.speaker
        : matchedOrig.speaker;

    return {
      cue: {
        ...cue,
        speaker: resolvedSpeaker,
      },
      voice,
      originalText: matchedOrig?.text || '',
      translatedText: cleanMixedScriptTranslation(cue.text) || cue.text,
      hasTranslation: true,
    };
  });
}

