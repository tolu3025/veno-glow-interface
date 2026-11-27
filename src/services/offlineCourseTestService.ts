import { supabase, isOnline } from '@/integrations/supabase/client';
import {
  LibraryCatalogItem,
  OfflineCourseTest,
  OfflineEssayQuestion,
  OfflineLibraryService,
  OfflineMCQQuestion,
  OfflineShortAnswerQuestion,
  SyncedOfflineCourse,
} from '@/services/offlineLibraryService';

export interface CourseSectionSummary {
  title: string;
  content: string;
}

export interface CourseStudyOutline {
  wordCount: number;
  estimatedMinutes: number;
  keyTerms: string[];
  sections: CourseSectionSummary[];
}

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'among', 'another', 'because',
  'before', 'being', 'below', 'between', 'could', 'course', 'define', 'defined',
  'during', 'either', 'every', 'example', 'examples', 'first', 'following',
  'found', 'further', 'however', 'important', 'including', 'into', 'known',
  'large', 'later', 'lecture', 'mainly', 'means', 'moreover', 'mostly', 'notes',
  'other', 'others', 'process', 'refers', 'several', 'should', 'since', 'small',
  'some', 'specific', 'study', 'system', 'systems', 'their', 'there', 'these',
  'they', 'thing', 'things', 'those', 'through', 'under', 'using', 'various',
  'where', 'which', 'while', 'within', 'without', 'would', 'chapter', 'section',
]);

function normalizeContentText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split(String.fromCharCode(0))
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitSentences(text: string): string[] {
  const normalized = text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  const rawSentences = normalized.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
  return rawSentences
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 35 &&
        s.length <= 280 &&
        !/^page\s+\d+/i.test(s) &&
        !/(openstax|creative commons|cc by|official.*reader|https?:\/\/|white screen|open educational resource)/i.test(s)
    );
}

function extractCandidateTerms(text: string): string[] {
  const counts = new Map<string, number>();

  // Match capitalized terms, acronyms, and meaningful content words
  const phraseMatches = text.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,}){0,2}\b/g) || [];
  for (const rawPhrase of phraseMatches) {
    const phrase = rawPhrase.trim();
    if (phrase.length < 3 || phrase.length > 36) continue;
    const lower = phrase.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    counts.set(phrase, (counts.get(phrase) || 0) + 2);
  }

  const wordMatches = text.match(/\b[a-zA-Z]{5,}\b/g) || [];
  for (const rawWord of wordMatches) {
    const lower = rawWord.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    const normalized = rawWord.charAt(0).toUpperCase() + rawWord.slice(1).toLowerCase();
    counts.set(normalized, (counts.get(normalized) || 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([term]) => term)
    .filter((term, idx, arr) => {
      const lower = term.toLowerCase();
      return arr.findIndex((t) => t.toLowerCase() === lower) === idx;
    })
    .slice(0, 80);
}

function deterministicShuffle<T>(items: T[], seedInput: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedInput.length; i++) {
    seed = (seed * 31 + seedInput.charCodeAt(i)) >>> 0;
  }

  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickDistractors(correctTerm: string, pool: string[], seedKey: string): string[] {
  const lowerCorrect = correctTerm.toLowerCase();
  const candidates = pool.filter((item) => {
    const lower = item.toLowerCase();
    return (
      lower !== lowerCorrect &&
      !lower.includes(lowerCorrect) &&
      !lowerCorrect.includes(lower) &&
      item.length >= 3
    );
  });

  const shuffled = deterministicShuffle(candidates, seedKey);
  const picked = shuffled.slice(0, 3);

  const fallbackPool = [
    'Empirical verification',
    'Structural decomposition',
    'Sequential synthesis',
    'Contextual equilibrium',
    'Analytical abstraction',
  ];
  for (const fb of fallbackPool) {
    if (picked.length >= 3) break;
    if (fb.toLowerCase() !== lowerCorrect && !picked.includes(fb)) {
      picked.push(fb);
    }
  }

  return picked.slice(0, 3);
}

interface DefinitionPair {
  term: string;
  definition: string;
  sourceSentence: string;
}

function extractDefinitions(sentences: string[]): DefinitionPair[] {
  const patterns = [
    /^([A-Z][a-zA-Z0-9\s-]{2,40}?)\s+(?:is defined as|refers to|means|denotes|represents|is the process of|is a type of|is an?)\s+(.{20,180})$/,
    /^([A-Z][a-zA-Z0-9\s-]{2,35}):\s+(.{20,180})$/,
  ];

  const results: DefinitionPair[] = [];
  const seen = new Set<string>();

  for (const sentence of sentences) {
    for (const pattern of patterns) {
      const match = sentence.match(pattern);
      if (match) {
        const term = match[1].trim();
        const def = match[2].trim().replace(/\.$/, '');
        const key = term.toLowerCase();
        if (!seen.has(key) && !STOP_WORDS.has(key) && term.split(/\s+/).length <= 5) {
          seen.add(key);
          results.push({
            term,
            definition: def,
            sourceSentence: sentence,
          });
        }
        break;
      }
    }
  }

  return results;
}

export class OfflineCourseTestService {
  /**
   * Resolve readable text content for a course (from file_content or a cached text Blob).
   */
  static async resolveCourseText(course: LibraryCatalogItem | SyncedOfflineCourse): Promise<string> {
    if (course.file_content && course.file_content.trim().length > 0) {
      return normalizeContentText(course.file_content);
    }

    const synced =
      'fileBlob' in course && course.fileBlob
        ? (course as SyncedOfflineCourse)
        : await OfflineLibraryService.getSyncedCourseById(course.id);

    if (synced?.file_content && synced.file_content.trim().length > 0) {
      return normalizeContentText(synced.file_content);
    }

    if (
      synced?.fileBlob &&
      (synced.mimeType?.startsWith('text/') ||
        synced.fileName?.toLowerCase().endsWith('.txt') ||
        synced.fileName?.toLowerCase().endsWith('.md'))
    ) {
      const text = await synced.fileBlob.text();
      return normalizeContentText(text);
    }

    return '';
  }

  /**
   * Build a structured offline study outline (chapters/sections, key terms, reading time)
   * directly from the course rep's uploaded course material text.
   */
  static buildStudyOutline(rawText: string, courseTitle?: string): CourseStudyOutline {
    const text = normalizeContentText(rawText);
    if (!text) {
      return {
        wordCount: 0,
        estimatedMinutes: 0,
        keyTerms: [],
        sections: [],
      };
    }

    const words = text.split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    const estimatedMinutes = Math.max(1, Math.ceil(wordCount / 180));
    const keyTerms = extractCandidateTerms(text).slice(0, 15);

    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const sections: CourseSectionSummary[] = [];

    if (paragraphs.length >= 2) {
      let currentTitle = courseTitle || 'Overview';
      let buffer: string[] = [];

      for (const para of paragraphs) {
        const isHeading =
          para.length <= 75 &&
          !para.endsWith('.') &&
          (para === para.toUpperCase() ||
            /^(chapter|unit|module|topic|section|part|\d+\.)/i.test(para));

        if (isHeading) {
          if (buffer.length > 0) {
            sections.push({ title: currentTitle, content: buffer.join('\n\n') });
            buffer = [];
          }
          currentTitle = para;
        } else {
          buffer.push(para);
          if (buffer.join(' ').length > 1400) {
            sections.push({ title: currentTitle, content: buffer.join('\n\n') });
            buffer = [];
            currentTitle = `Section ${sections.length + 1}`;
          }
        }
      }

      if (buffer.length > 0) {
        sections.push({ title: currentTitle, content: buffer.join('\n\n') });
      }
    } else {
      // Single long block (common after PDF whitespace normalization) — group sentences into study modules
      const sentences = splitSentences(text);
      const chunkSize = Math.max(4, Math.ceil(sentences.length / 5));
      for (let i = 0; i < sentences.length; i += chunkSize) {
        const slice = sentences.slice(i, i + chunkSize);
        if (slice.length > 0) {
          sections.push({
            title: `Module ${sections.length + 1}`,
            content: slice.join(' '),
          });
        }
      }
    }

    return {
      wordCount,
      estimatedMinutes,
      keyTerms,
      sections: sections.slice(0, 20),
    };
  }

  /**
   * Generate a complete, playable offline test directly from synced course material text.
   * Works 100% offline with zero network calls and persists the test in IndexedDB.
   */
  static async generateOfflineTestFromMaterial(params: {
    course: LibraryCatalogItem | SyncedOfflineCourse;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    mcqCount?: number;
    timeLimitMinutes?: number;
    seedSuffix?: string;
  }): Promise<OfflineCourseTest> {
    const {
      course,
      difficulty = 'intermediate',
      mcqCount = 15,
      timeLimitMinutes = 20,
      seedSuffix = String(Date.now()),
    } = params;

    const text = await this.resolveCourseText(course);
    if (!text || text.length < 60) {
      throw new Error(
        'This course material does not have enough extracted text yet for offline test generation. Try syncing while online or opening the cached PDF.'
      );
    }

    const sentences = splitSentences(text);
    const terms = extractCandidateTerms(text);
    const definitions = extractDefinitions(sentences);
    const courseLabel = course.course_code || course.course_name || course.title;

    const sectionA: OfflineMCQQuestion[] = [];
    const usedSentences = new Set<string>();

    // 1. Definition-based MCQs
    const shuffledDefs = deterministicShuffle(definitions, `${course.id}-${seedSuffix}-defs`);
    for (const def of shuffledDefs) {
      if (sectionA.length >= mcqCount) break;
      usedSentences.add(def.sourceSentence);

      const distractors = pickDistractors(def.term, terms, `${def.term}-${seedSuffix}`);
      const allOptions = deterministicShuffle([def.term, ...distractors], `${def.term}-opts-${seedSuffix}`);
      const correctIndex = allOptions.indexOf(def.term);

      sectionA.push({
        id: sectionA.length + 1,
        question: `In ${courseLabel}, which concept best matches the description: "${def.definition}"?`,
        options: allOptions,
        correctAnswer: correctIndex,
        explanation: `From course material: "${def.sourceSentence}"`,
        type: 'objective',
      });
    }

    // 2. Contextual fill-in-the-blank MCQs from informative course sentences
    const candidateSentences = deterministicShuffle(
      sentences.filter((s) => !usedSentences.has(s)),
      `${course.id}-${seedSuffix}-sents`
    );

    for (const sentence of candidateSentences) {
      if (sectionA.length >= mcqCount) break;

      // Pick a salient term from terms[] appearing inside this sentence
      const matchingTerms = terms.filter((term) => {
        const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        return term.length >= 4 && regex.test(sentence);
      });

      const targetTerm =
        difficulty === 'advanced'
          ? matchingTerms[matchingTerms.length - 1]
          : matchingTerms[0];

      if (!targetTerm) continue;

      const regex = new RegExp(`\\b${targetTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const matchedText = sentence.match(regex)?.[0] || targetTerm;
      const blankedSentence = sentence.replace(regex, '________');

      if (blankedSentence === sentence) continue;

      const distractors = pickDistractors(matchedText, terms, `${sentence.slice(0, 20)}-${seedSuffix}`);
      const allOptions = deterministicShuffle([matchedText, ...distractors], `${sentence.slice(0, 15)}-opt-${seedSuffix}`);
      const correctIndex = allOptions.indexOf(matchedText);

      usedSentences.add(sentence);
      sectionA.push({
        id: sectionA.length + 1,
        question: `Complete the statement from ${courseLabel}: "${blankedSentence}"`,
        options: allOptions,
        correctAnswer: correctIndex,
        explanation: `Source excerpt: "${sentence}"`,
        type: 'objective',
      });
    }

    // 3. Statement identification MCQs if we still need more questions
    if (sectionA.length < Math.min(mcqCount, 10) && sentences.length >= 4) {
      const remaining = deterministicShuffle(
        sentences.filter((s) => !usedSentences.has(s)),
        `${course.id}-stmt-${seedSuffix}`
      );
      for (const trueSentence of remaining) {
        if (sectionA.length >= mcqCount) break;
        const snippet = trueSentence.length > 110 ? `${trueSentence.slice(0, 107)}...` : trueSentence;
        const otherTerms = terms.slice(0, 6);
        const fakeStatements = [
          `${courseLabel} explicitly states that ${otherTerms[0] || 'this concept'} cannot apply in any context.`,
          `According to the course notes, ${otherTerms[1] || 'the primary principle'} is unrelated to ${otherTerms[2] || 'the topic'}.`,
          `The uploaded material concludes that ${otherTerms[3] || 'key mechanisms'} are always excluded from practice.`,
        ];
        const allOptions = deterministicShuffle([snippet, ...fakeStatements], `${snippet}-${seedSuffix}`);
        sectionA.push({
          id: sectionA.length + 1,
          question: `Which of the following statements is supported by the ${courseLabel} course material?`,
          options: allOptions,
          correctAnswer: allOptions.indexOf(snippet),
          explanation: `Verified directly from the uploaded material: "${trueSentence}"`,
          type: 'objective',
        });
      }
    }

    if (sectionA.length === 0) {
      throw new Error('Could not extract enough distinct concepts from this material to build an offline test.');
    }

    // Section B: Short Answer recall prompts
    const sectionB: OfflineShortAnswerQuestion[] = [];
    for (const def of shuffledDefs.slice(0, 5)) {
      sectionB.push({
        id: sectionB.length + 1,
        question: `Briefly explain "${def.term}" as covered in ${courseLabel}.`,
        expectedAnswer: def.sourceSentence,
        type: 'short_answer',
      });
    }
    if (sectionB.length === 0) {
      for (const term of terms.slice(0, 4)) {
        const supportSentence = sentences.find((s) => s.toLowerCase().includes(term.toLowerCase()));
        if (supportSentence) {
          sectionB.push({
            id: sectionB.length + 1,
            question: `Describe the role or meaning of "${term}" in ${courseLabel}.`,
            expectedAnswer: supportSentence,
            type: 'short_answer',
          });
        }
      }
    }

    // Section C: Essay / comprehension prompts
    const outline = this.buildStudyOutline(text, course.course_title || course.title);
    const sectionC: OfflineEssayQuestion[] = outline.sections.slice(0, 3).map((sec, idx) => ({
      id: idx + 1,
      question: `Discuss the core ideas covered in "${sec.title}" of ${course.course_name || course.title}, highlighting key terms and practical implications.`,
      keyPoints: sec.content.slice(0, 400) + (sec.content.length > 400 ? '...' : ''),
      type: 'essay',
    }));

    const nowIso = new Date().toISOString();
    const offlineTest: OfflineCourseTest = {
      id: `offtest_${course.id}_${difficulty}_${Date.now()}`,
      courseId: course.id,
      course_name: course.course_name || course.title,
      course_code: course.course_code || 'COURSE',
      course_title: course.course_title || course.title,
      institution: course.institution,
      department: course.department,
      difficulty,
      question_type: 'legacy',
      generationSource: 'offline_engine',
      timeLimitMinutes,
      sections: {
        sectionA,
        sectionB,
        sectionC,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await OfflineLibraryService.saveOfflineTest(offlineTest);
    return offlineTest;
  }

  /**
   * Generate a test via AI when online and persist it to IndexedDB for offline reuse.
   * Automatically falls back to the on-device offline generator if offline or AI generation fails.
   */
  static async generateAndCacheCourseTest(params: {
    course: LibraryCatalogItem | SyncedOfflineCourse;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    questionType?: 'mcq' | 'essay' | 'legacy';
    preferAI?: boolean;
  }): Promise<OfflineCourseTest> {
    const { course, difficulty = 'intermediate', questionType = 'legacy', preferAI = true } = params;
    const content = await this.resolveCourseText(course);

    if (preferAI && isOnline() && content) {
      try {
        const { data, error } = await supabase.functions.invoke('generate-pdf-questions', {
          body: {
            course_name: course.course_name || course.title,
            course_code: course.course_code || 'COURSE',
            course_title: course.course_title || course.title,
            pdf_content: content,
            difficulty,
            question_type: questionType === 'legacy' ? undefined : questionType,
          },
        });

        if (!error && data?.success && data?.sections) {
          const nowIso = new Date().toISOString();
          const sectionACount = data.sections.sectionA?.length || 0;
          const aiTest: OfflineCourseTest = {
            id: `aitest_${course.id}_${difficulty}_${Date.now()}`,
            courseId: course.id,
            course_name: course.course_name || course.title,
            course_code: course.course_code || 'COURSE',
            course_title: course.course_title || course.title,
            institution: course.institution,
            department: course.department,
            difficulty,
            question_type: data.question_type || questionType,
            generationSource: 'ai',
            timeLimitMinutes: Math.max(15, sectionACount >= 30 ? 35 : 20),
            sections: {
              sectionA: data.sections.sectionA || [],
              sectionB: data.sections.sectionB || [],
              sectionC: data.sections.sectionC || [],
            },
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await OfflineLibraryService.saveOfflineTest(aiTest);
          return aiTest;
        }
      } catch (err) {
        console.warn('AI generation failed, falling back to offline test engine:', err);
      }
    }

    return this.generateOfflineTestFromMaterial({
      course,
      difficulty,
    });
  }

  /**
   * Sync a course rep's uploaded course material AND ensure it has an offline test cached locally.
   */
  static async syncCourseWithOfflineTest(
    course: LibraryCatalogItem,
    options?: { preferAI?: boolean; difficulty?: 'beginner' | 'intermediate' | 'advanced' }
  ): Promise<{ syncedCourse: SyncedOfflineCourse; offlineTest: OfflineCourseTest | null }> {
    const syncedCourse = await OfflineLibraryService.syncCourse(course);
    const existingTests = await OfflineLibraryService.getOfflineTests(course.id);

    if (existingTests.length > 0) {
      return { syncedCourse, offlineTest: existingTests[0] };
    }

    try {
      const offlineTest = await this.generateAndCacheCourseTest({
        course: syncedCourse,
        difficulty: options?.difficulty || 'intermediate',
        preferAI: options?.preferAI ?? true,
      });
      return { syncedCourse, offlineTest };
    } catch (err) {
      console.warn(`Could not auto-build offline test for ${course.title}:`, err);
      return { syncedCourse, offlineTest: null };
    }
  }
}
