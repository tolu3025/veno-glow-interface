import { supabase, isOnline } from '@/integrations/supabase/client';
import {
  CachedBankQuestion,
  LibraryCatalogItem,
  OfflineCourseTest,
  OfflineLibraryService,
  OfflineMCQQuestion,
  TopicOfflineLibrary,
} from '@/services/offlineLibraryService';

export interface DiscoveredTopicSummary {
  topic: string;
  subject: string;
  questionBankCount: number;
  pastQuestionCount: number;
  totalCount: number;
  difficulties: string[];
  examTypes: string[];
}

export interface FilteredSourcesResult {
  questions: CachedBankQuestion[];
  pastQuestions: LibraryCatalogItem[];
}

const TOPIC_KEYWORD_RULES: Array<{ topic: string; keywords: string[]; subjects?: string[] }> = [
  // Biology
  { topic: 'Cell Biology & Organelles', keywords: ['cell', 'mitochondria', 'ribosome', 'nucleus', 'organelle', 'membrane', 'osmosis', 'diffusion', 'mitosis', 'meiosis'], subjects: ['biology'] },
  { topic: 'Genetics & Evolution', keywords: ['gene', 'dna', 'rna', 'chromosome', 'allele', 'mendel', 'mutation', 'evolution', 'natural selection', 'heredity'], subjects: ['biology'] },
  { topic: 'Ecology & Ecosystems', keywords: ['ecosystem', 'food chain', 'habitat', 'population', 'biome', 'symbiosis', 'parasitism', 'photosynthesis', 'carbon cycle'], subjects: ['biology'] },
  { topic: 'Human Anatomy & Physiology', keywords: ['heart', 'blood', 'kidney', 'liver', 'nervous', 'neuron', 'respiration', 'digestion', 'enzyme', 'hormone', 'skeleton'], subjects: ['biology'] },
  // Chemistry
  { topic: 'Atomic Structure & Bonding', keywords: ['atom', 'electron', 'proton', 'neutron', 'orbital', 'isotope', 'covalent', 'ionic', 'periodic table', 'valency'], subjects: ['chemistry'] },
  { topic: 'Organic Chemistry', keywords: ['alkane', 'alkene', 'alkyne', 'hydrocarbon', 'polymer', 'ester', 'alcohol', 'carboxylic', 'benzene', 'isomer'], subjects: ['chemistry'] },
  { topic: 'Acids, Bases & Equilibrium', keywords: ['acid', 'base', 'ph', 'titration', 'salt', 'buffer', 'equilibrium', 'le chatelier', 'redox', 'oxidation', 'electrolysis'], subjects: ['chemistry'] },
  { topic: 'Stoichiometry & Gas Laws', keywords: ['mole', 'molar', 'boyle', 'charles', 'ideal gas', 'pressure', 'volume', 'avogadro', 'stoichiometry'], subjects: ['chemistry'] },
  // Physics
  { topic: 'Mechanics & Motion', keywords: ['velocity', 'acceleration', 'force', 'newton', 'momentum', 'projectile', 'friction', 'gravity', 'work', 'energy', 'power'], subjects: ['physics'] },
  { topic: 'Electricity & Magnetism', keywords: ['current', 'voltage', 'resistance', 'ohm', 'capacitor', 'inductor', 'magnetic', 'circuit', 'coulomb', 'transformer'], subjects: ['physics'] },
  { topic: 'Waves, Sound & Optics', keywords: ['wave', 'frequency', 'wavelength', 'refraction', 'reflection', 'lens', 'mirror', 'sound', 'doppler', 'diffraction'], subjects: ['physics'] },
  { topic: 'Heat & Thermodynamics', keywords: ['heat', 'temperature', 'thermodynamics', 'specific heat', 'latent', 'conduction', 'convection', 'radiation', 'entropy'], subjects: ['physics'] },
  // Mathematics
  { topic: 'Algebra & Equations', keywords: ['equation', 'quadratic', 'polynomial', 'factor', 'inequality', 'simultaneous', 'logarithm', 'indices', 'surds'], subjects: ['mathematics', 'math'] },
  { topic: 'Calculus & Functions', keywords: ['derivative', 'differentiate', 'integral', 'integrate', 'limit', 'gradient', 'tangent', 'maximum', 'minimum'], subjects: ['mathematics', 'math'] },
  { topic: 'Geometry & Trigonometry', keywords: ['triangle', 'circle', 'angle', 'sine', 'cosine', 'tangent', 'trigonometry', 'polygon', 'area', 'volume', 'perimeter'], subjects: ['mathematics', 'math'] },
  { topic: 'Probability & Statistics', keywords: ['probability', 'mean', 'median', 'mode', 'variance', 'standard deviation', 'permutation', 'combination'], subjects: ['mathematics', 'math'] },
  // English
  { topic: 'Grammar & Lexis', keywords: ['synonym', 'antonym', 'nearest in meaning', 'opposite in meaning', 'noun', 'verb', 'adverb', 'preposition', 'clause', 'tense'], subjects: ['english', 'use of english'] },
  { topic: 'Oral English & Phonetics', keywords: ['vowel', 'consonant', 'stress', 'rhyme', 'phonetic', 'syllable', 'intonation'], subjects: ['english', 'use of english'] },
  // Social Sciences & Tech
  { topic: 'Economics & Markets', keywords: ['demand', 'supply', 'elasticity', 'inflation', 'gdp', 'monetary', 'fiscal', 'market', 'utility', 'monopoly'], subjects: ['economics', 'commerce'] },
  { topic: 'Government & Politics', keywords: ['constitution', 'democracy', 'federalism', 'legislature', 'executive', 'judiciary', 'electoral', 'sovereignty'], subjects: ['government', 'civic'] },
  { topic: 'Computing & Programming', keywords: ['algorithm', 'data structure', 'array', 'database', 'sql', 'network', 'protocol', 'compiler', 'operating system', 'binary', 'loop'], subjects: ['computer', 'csc', 'ict'] },
];

export function inferTopicLabel(params: {
  explicitTopic?: string | null;
  subject?: string | null;
  text: string;
}): string {
  const explicit = params.explicitTopic?.trim();
  if (explicit) return explicit;

  const subjectLower = (params.subject || '').toLowerCase();
  const textLower = params.text.toLowerCase();

  let bestTopic = '';
  let bestScore = 0;

  for (const rule of TOPIC_KEYWORD_RULES) {
    const subjectBonus = rule.subjects?.some((s) => subjectLower.includes(s)) ? 1 : 0;
    let hits = 0;
    for (const kw of rule.keywords) {
      if (textLower.includes(kw)) {
        hits += kw.includes(' ') ? 2 : 1;
      }
    }
    const score = hits > 0 ? hits + subjectBonus : 0;
    if (score > bestScore) {
      bestScore = score;
      bestTopic = rule.topic;
    }
  }

  return bestTopic || 'General';
}

export class TopicLibraryService {
  /**
   * Fetch Question Bank items (and user test_questions) from Supabase when online,
   * cache them into IndexedDB, and fall back to IndexedDB cache offline.
   */
  static async syncQuestionBankCache(forceRefresh = false): Promise<{
    questions: CachedBankQuestion[];
    fromCache: boolean;
    lastSyncedAt?: string;
  }> {
    const cached = await OfflineLibraryService.getCachedQuestionBank();
    const lastSyncedAt = await OfflineLibraryService.getLastQuestionBankSyncAt();

    if (!isOnline() || (!forceRefresh && cached.length > 0)) {
      return { questions: cached, fromCache: true, lastSyncedAt };
    }

    try {
      interface RawQuestionRow {
        id: string;
        subject: string | null;
        topic?: string | null;
        difficulty: string | null;
        semester: string | null;
        question: string;
        options: unknown;
        answer: number;
        explanation: string | null;
        updated_at: string | null;
      }

      const bankRows: RawQuestionRow[] = [];
      const pageSize = 1000;
      for (let page = 0; page < 3; page++) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        const { data, error } = await supabase
          .from('questions')
          .select('id, subject, topic, difficulty, semester, question, options, answer, explanation, updated_at')
          .order('subject', { ascending: true })
          .range(from, to);

        if (error) throw error;
        if (!data || data.length === 0) break;
        bankRows.push(...(data as RawQuestionRow[]));
        if (data.length < pageSize) break;
      }

      const { data: testQRows } = await supabase
        .from('test_questions')
        .select('id, subject, difficulty, semester, question, options, answer, explanation, updated_at')
        .not('subject', 'is', null)
        .limit(1000);

      const normalizedBank: CachedBankQuestion[] = bankRows.map((q) => {
        const subject = (q.subject || 'General').trim();
        const combinedText = `${q.question || ''} ${q.explanation || ''}`;
        return {
          id: q.id,
          source: 'question_bank',
          subject,
          explicitTopic: q.topic || null,
          topic: inferTopicLabel({
            explicitTopic: q.topic,
            subject,
            text: combinedText,
          }),
          difficulty: (q.difficulty || 'intermediate') as 'beginner' | 'intermediate' | 'advanced',
          semester: q.semester || null,
          question: q.question,
          options: Array.isArray(q.options) ? q.options.map((o: unknown) => String(o)) : [],
          answer: typeof q.answer === 'number' ? q.answer : 0,
          explanation: q.explanation || null,
          updated_at: q.updated_at || null,
        };
      });

      const normalizedTestQ: CachedBankQuestion[] = (testQRows || []).map((q) => {
        const subject = (q.subject || 'General').trim();
        const combinedText = `${q.question || ''} ${q.explanation || ''}`;
        return {
          id: `tq_${q.id}`,
          source: 'user_test',
          subject,
          explicitTopic: null,
          topic: inferTopicLabel({
            explicitTopic: null,
            subject,
            text: combinedText,
          }),
          difficulty: (q.difficulty || 'intermediate') as 'beginner' | 'intermediate' | 'advanced',
          semester: q.semester || null,
          question: q.question,
          options: Array.isArray(q.options) ? q.options.map((o: unknown) => String(o)) : [],
          answer: typeof q.answer === 'number' ? q.answer : 0,
          explanation: q.explanation || null,
          updated_at: q.updated_at || null,
        };
      });

      const combined = [...normalizedBank, ...normalizedTestQ];
      await OfflineLibraryService.replaceQuestionBankCache(combined);
      const syncedNow = await OfflineLibraryService.getLastQuestionBankSyncAt();

      return { questions: combined, fromCache: false, lastSyncedAt: syncedNow };
    } catch (error) {
      console.warn('Failed to sync question bank cache, using IndexedDB fallback:', error);
      return { questions: cached, fromCache: true, lastSyncedAt };
    }
  }

  /**
   * Load both Question Bank and Past Questions (with cached content),
   * and discover all subjects & topics across both sources.
   */
  static async loadSourcesAndDiscoverTopics(options?: {
    forceRefresh?: boolean;
    subjectFilter?: string;
    examTypeFilter?: string;
  }): Promise<{
    questions: CachedBankQuestion[];
    pastQuestions: LibraryCatalogItem[];
    subjects: string[];
    examTypes: string[];
    topics: DiscoveredTopicSummary[];
    lastQuestionBankSyncAt?: string;
  }> {
    const [qBankRes, catalogRes, syncedItems] = await Promise.all([
      this.syncQuestionBankCache(options?.forceRefresh),
      OfflineLibraryService.fetchAndCacheCatalog(),
      OfflineLibraryService.getSyncedCourses(),
    ]);

    const syncedMap = new Map(syncedItems.map((s) => [s.id, s]));

    const pastQuestions = catalogRes.items
      .filter((item) => item.source === 'past_question')
      .map((pq) => {
        const synced = syncedMap.get(pq.id);
        return synced ? { ...pq, file_content: synced.file_content || pq.file_content } : pq;
      });

    const subjectSet = new Set<string>();
    const examTypeSet = new Set<string>();

    for (const q of qBankRes.questions) {
      if (q.subject) subjectSet.add(q.subject);
    }
    for (const pq of pastQuestions) {
      if (pq.subject) subjectSet.add(pq.subject.trim());
      if (pq.exam_type) examTypeSet.add(pq.exam_type);
    }

    const topicMap = new Map<
      string,
      {
        topic: string;
        subject: string;
        questionBankCount: number;
        pastQuestionCount: number;
        difficulties: Set<string>;
        examTypes: Set<string>;
      }
    >();

    const matchesSubject = (subj?: string | null) => {
      if (!options?.subjectFilter || options.subjectFilter === 'all') return true;
      if (!subj) return false;
      const a = subj.trim().toLowerCase();
      const b = options.subjectFilter.trim().toLowerCase();
      return a === b || a.includes(b) || b.includes(a);
    };

    for (const q of qBankRes.questions) {
      if (!matchesSubject(q.subject)) continue;
      const key = `${q.subject.toLowerCase()}::${q.topic.toLowerCase()}`;
      if (!topicMap.has(key)) {
        topicMap.set(key, {
          topic: q.topic,
          subject: q.subject,
          questionBankCount: 0,
          pastQuestionCount: 0,
          difficulties: new Set(),
          examTypes: new Set(),
        });
      }
      const entry = topicMap.get(key)!;
      entry.questionBankCount++;
      entry.difficulties.add(q.difficulty);
    }

    for (const pq of pastQuestions) {
      if (!matchesSubject(pq.subject)) continue;
      if (options?.examTypeFilter && options.examTypeFilter !== 'all' && pq.exam_type !== options.examTypeFilter) {
        continue;
      }

      const pqSubject = (pq.subject || 'General').trim();
      const pqText = `${pq.title || ''} ${pq.subject || ''} ${pq.file_content || ''}`;
      const inferredTopic = inferTopicLabel({
        explicitTopic: null,
        subject: pqSubject,
        text: pqText,
      });

      const key = `${pqSubject.toLowerCase()}::${inferredTopic.toLowerCase()}`;
      if (!topicMap.has(key)) {
        topicMap.set(key, {
          topic: inferredTopic,
          subject: pqSubject,
          questionBankCount: 0,
          pastQuestionCount: 0,
          difficulties: new Set(),
          examTypes: new Set(),
        });
      }
      const entry = topicMap.get(key)!;
      entry.pastQuestionCount++;
      if (pq.exam_type) entry.examTypes.add(pq.exam_type);
    }

    const topics: DiscoveredTopicSummary[] = Array.from(topicMap.values())
      .map((entry) => ({
        topic: entry.topic,
        subject: entry.subject,
        questionBankCount: entry.questionBankCount,
        pastQuestionCount: entry.pastQuestionCount,
        totalCount: entry.questionBankCount + entry.pastQuestionCount,
        difficulties: Array.from(entry.difficulties),
        examTypes: Array.from(entry.examTypes),
      }))
      .sort((a, b) => b.totalCount - a.totalCount || a.topic.localeCompare(b.topic));

    return {
      questions: qBankRes.questions,
      pastQuestions,
      subjects: Array.from(subjectSet).sort((a, b) => a.localeCompare(b)),
      examTypes: Array.from(examTypeSet).sort(),
      topics,
      lastQuestionBankSyncAt: qBankRes.lastSyncedAt,
    };
  }

  /**
   * Filter Question Bank and Past Questions by subject, topics, difficulty, exam type, year, and keyword.
   */
  static filterSourcesByTopics(params: {
    questions: CachedBankQuestion[];
    pastQuestions: LibraryCatalogItem[];
    subject?: string;
    topics?: string[];
    difficulty?: string;
    examType?: string;
    year?: string;
    searchQuery?: string;
  }): FilteredSourcesResult {
    const {
      questions,
      pastQuestions,
      subject = 'all',
      topics = [],
      difficulty = 'all',
      examType = 'all',
      year = 'all',
      searchQuery = '',
    } = params;

    const normalizedSubject = subject.trim().toLowerCase();
    const normalizedTopics = topics.map((t) => t.trim().toLowerCase()).filter(Boolean);
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const matchesSubject = (itemSubject?: string | null) => {
      if (!normalizedSubject || normalizedSubject === 'all') return true;
      if (!itemSubject) return false;
      const s = itemSubject.trim().toLowerCase();
      return s === normalizedSubject || s.includes(normalizedSubject) || normalizedSubject.includes(s);
    };

    const filteredQuestions = questions.filter((q) => {
      if (!matchesSubject(q.subject)) return false;
      if (difficulty !== 'all' && q.difficulty !== difficulty) return false;

      if (normalizedTopics.length > 0) {
        const qTopic = q.topic.toLowerCase();
        const qText = `${q.question} ${q.explanation || ''}`.toLowerCase();
        const topicMatch = normalizedTopics.some(
          (t) => qTopic === t || qTopic.includes(t) || t.includes(qTopic) || qText.includes(t)
        );
        if (!topicMatch) return false;
      }

      if (normalizedQuery) {
        const hay = `${q.subject} ${q.topic} ${q.question} ${q.explanation || ''}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }

      return true;
    });

    const filteredPastQuestions = pastQuestions.filter((pq) => {
      if (!matchesSubject(pq.subject)) return false;
      if (examType !== 'all' && pq.exam_type !== examType) return false;
      if (year !== 'all' && pq.year !== year) return false;

      const pqText = `${pq.title || ''} ${pq.subject || ''} ${pq.school || ''} ${pq.exam_type || ''} ${pq.file_content || ''}`;
      const pqInferredTopic = inferTopicLabel({
        explicitTopic: null,
        subject: pq.subject,
        text: pqText,
      }).toLowerCase();

      if (normalizedTopics.length > 0) {
        const pqLower = pqText.toLowerCase();
        const topicMatch = normalizedTopics.some(
          (t) =>
            pqInferredTopic === t ||
            pqInferredTopic.includes(t) ||
            t.includes(pqInferredTopic) ||
            pqLower.includes(t)
        );
        if (!topicMatch) return false;
      }

      if (normalizedQuery) {
        if (!pqText.toLowerCase().includes(normalizedQuery)) return false;
      }

      return true;
    });

    return {
      questions: filteredQuestions,
      pastQuestions: filteredPastQuestions,
    };
  }

  /**
   * Generate an offline library bundle + offline CBT test from topic-filtered
   * Question Bank items and Past Questions.
   */
  static async generateOfflineLibraryFromTopics(params: {
    title?: string;
    subject: string;
    topics: string[];
    difficulty?: string;
    examType?: string;
    questions: CachedBankQuestion[];
    pastQuestions: LibraryCatalogItem[];
    syncPastQuestionFiles?: boolean;
  }): Promise<{ library: TopicOfflineLibrary; offlineTest: OfflineCourseTest | null }> {
    const {
      subject,
      topics,
      difficulty = 'all',
      examType = 'all',
      questions,
      pastQuestions,
      syncPastQuestionFiles = true,
    } = params;

    if (questions.length === 0 && pastQuestions.length === 0) {
      throw new Error('Select at least one Question Bank item or Past Question to generate an offline library.');
    }

    const displaySubject = subject === 'all' ? (questions[0]?.subject || pastQuestions[0]?.subject || 'Multi-Subject') : subject;
    const topicLabel = topics.length > 0 ? topics.slice(0, 3).join(', ') + (topics.length > 3 ? ` +${topics.length - 3}` : '') : 'All Topics';
    const libraryTitle = params.title?.trim() || `${displaySubject} — ${topicLabel} Offline Library`;

    // Sync matching past question files offline when online
    const syncedPastQuestions: LibraryCatalogItem[] = [];
    for (const pq of pastQuestions) {
      if (syncPastQuestionFiles && isOnline()) {
        try {
          const synced = await OfflineLibraryService.syncCourse(pq);
          syncedPastQuestions.push(synced);
          continue;
        } catch (err) {
          console.warn(`Could not download past question file for ${pq.title}:`, err);
        }
      }
      syncedPastQuestions.push(pq);
    }

    // Compile structured study notes from question bank explanations & past questions
    const notesLines: string[] = [
      `${libraryTitle.toUpperCase()}`,
      `Subject: ${displaySubject}`,
      `Topics: ${topics.length > 0 ? topics.join(', ') : 'All Covered Topics'}`,
      `Difficulty: ${difficulty === 'all' ? 'All Levels' : difficulty}`,
      `Generated: ${new Date().toLocaleString()}`,
      `Included: ${questions.length} Question Bank item(s), ${syncedPastQuestions.length} Past Question resource(s)`,
      '',
      '============================================================',
      'TOPIC STUDY NOTES & VERIFIED SOLUTIONS',
      '============================================================',
      '',
    ];

    const questionsByTopic = new Map<string, CachedBankQuestion[]>();
    for (const q of questions) {
      const t = q.topic || 'General';
      const arr = questionsByTopic.get(t) || [];
      arr.push(q);
      questionsByTopic.set(t, arr);
    }

    for (const [topicName, topicQuestions] of questionsByTopic.entries()) {
      notesLines.push(`## TOPIC: ${topicName} (${topicQuestions.length} questions)`);
      notesLines.push('');

      topicQuestions.forEach((q, idx) => {
        const correctOptionText = q.options[q.answer] || '';
        notesLines.push(`${idx + 1}. ${q.question}`);
        if (correctOptionText) {
          notesLines.push(`   Answer: ${String.fromCharCode(65 + q.answer)}. ${correctOptionText}`);
        }
        if (q.explanation) {
          notesLines.push(`   Explanation: ${q.explanation}`);
        }
        notesLines.push('');
      });
    }

    if (syncedPastQuestions.length > 0) {
      notesLines.push('============================================================');
      notesLines.push('LINKED PAST QUESTIONS & PDF ARCHIVE');
      notesLines.push('============================================================');
      notesLines.push('');

      syncedPastQuestions.forEach((pq, idx) => {
        notesLines.push(
          `${idx + 1}. ${pq.title} (${pq.exam_type?.toUpperCase() || 'EXAM'} • ${pq.school || 'Institution'} • ${pq.year || 'N/A'})`
        );
        if (pq.file_content) {
          notesLines.push(`   Excerpt: ${pq.file_content.slice(0, 300)}...`);
        }
      });
    }

    const studyNotesText = notesLines.join('\n');
    const nowIso = new Date().toISOString();
    const libraryId = `topiclib_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Build an Offline CBT Test from the filtered Question Bank questions
    let offlineTest: OfflineCourseTest | null = null;
    if (questions.length > 0) {
      const mcqItems: OfflineMCQQuestion[] = questions.map((q, idx) => ({
        id: idx + 1,
        question: q.question,
        options: q.options,
        correctAnswer: q.answer,
        explanation: q.explanation || `Topic: ${q.topic} (${q.difficulty})`,
        type: 'objective',
      }));

      offlineTest = {
        id: `topictest_${libraryId}`,
        courseId: libraryId,
        course_name: libraryTitle,
        course_code: displaySubject.toUpperCase().slice(0, 10),
        course_title: `Topic Library Test (${topicLabel})`,
        department: displaySubject,
        difficulty: (difficulty === 'all' ? 'intermediate' : difficulty) as 'beginner' | 'intermediate' | 'advanced',
        question_type: 'mcq',
        generationSource: 'offline_engine',
        timeLimitMinutes: Math.max(10, Math.min(60, Math.ceil(mcqItems.length * 1.2))),
        sections: {
          sectionA: mcqItems,
          sectionB: [],
          sectionC: [],
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await OfflineLibraryService.saveOfflineTest(offlineTest);
    }

    const examTypes = Array.from(
      new Set([
        ...(examType !== 'all' ? [examType] : []),
        ...syncedPastQuestions.map((p) => p.exam_type).filter((x): x is string => Boolean(x)),
      ])
    );

    const payloadBytes = new Blob([
      studyNotesText,
      JSON.stringify(questions),
      JSON.stringify(syncedPastQuestions.map((p) => ({ ...p, fileBlob: undefined }))),
    ]).size;

    const library: TopicOfflineLibrary = {
      id: libraryId,
      title: libraryTitle,
      subject: displaySubject,
      topics: topics.length > 0 ? topics : Array.from(questionsByTopic.keys()),
      difficulty,
      examTypes,
      questions,
      pastQuestions: syncedPastQuestions,
      studyNotesText,
      generatedTestId: offlineTest?.id,
      storedBytes: payloadBytes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await OfflineLibraryService.saveTopicLibrary(library);
    return { library, offlineTest };
  }
}
