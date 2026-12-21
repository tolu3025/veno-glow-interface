import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Subjects that typically involve calculations
const CALCULATION_SUBJECTS = [
  'physics', 'mathematics', 'math', 'maths', 'chemistry', 'economics',
  'accounting', 'statistics', 'calculus', 'algebra', 'geometry',
  'trigonometry', 'mechanics', 'thermodynamics', 'kinematics',
  'dynamics', 'statics', 'quantum', 'engineering', 'finance',
  'quantitative', 'numerical', 'arithmetic', 'computation', 'further mathematics'
];

// Variety lenses injected per game so consecutive challenges never feel repetitive
const VARIETY_LENSES = [
  'real-world applied scenarios, problem-solving, and cause-and-effect reasoning',
  'lesser-tested syllabus subtopics, edge cases, and multi-step conceptual synthesis',
  'contemporary Nigerian & global contexts, practical laboratory/field observations, and analytical comparisons',
  'unexpected angles, error-spotting/diagnostic reasoning, and quantitative or structural relationships',
  'intermediate-to-advanced curriculum nuances, real exam traps, and comparative distinctions',
  'data interpretation, practical case studies, and cross-topic connections'
];

const MODEL_CANDIDATES = ['gpt-4.1-2025-04-14', 'gpt-4.1', 'gpt-4o'];

function isCalculationSubject(subject: string): boolean {
  const lowerSubject = subject.toLowerCase();
  if (
    lowerSubject.includes('calculation') ||
    lowerSubject.includes('solve') ||
    lowerSubject.includes('compute') ||
    lowerSubject.includes('formula')
  ) {
    return true;
  }
  return CALCULATION_SUBJECTS.some((calcSubject) => lowerSubject.includes(calcSubject));
}

function getDifficultyFromStreak(streak: number, is4MinMode: boolean, explicitDifficulty?: string): string {
  if (explicitDifficulty && ['easy', 'medium', 'hard', 'expert'].includes(explicitDifficulty.toLowerCase())) {
    return explicitDifficulty.toLowerCase();
  }

  let difficulty: string;
  if (streak <= 4) {
    difficulty = 'easy';
  } else if (streak <= 10) {
    difficulty = 'medium';
  } else if (streak <= 20) {
    difficulty = 'hard';
  } else {
    difficulty = 'expert';
  }

  if (is4MinMode) {
    if (difficulty === 'easy') difficulty = 'medium';
    else if (difficulty === 'medium') difficulty = 'hard';
    else if (difficulty === 'hard') difficulty = 'expert';
  }

  return difficulty;
}

function getQuestionCount(durationSeconds: number, explicitCount?: number): number {
  if (typeof explicitCount === 'number' && explicitCount >= 3 && explicitCount <= 25) {
    return explicitCount;
  }
  switch (durationSeconds) {
    case 30: return 3;
    case 60: return 5;
    case 120: return 10;
    case 240: return 15;
    case 300: return 20;
    default: return 10;
  }
}

function stripOptionPrefix(text: string): string {
  return String(text ?? '')
    .trim()
    .replace(/^[A-Da-d][\.\)\:\-]\s+/, '')
    .trim();
}

function normalizeForCompare(text: string): string {
  return stripOptionPrefix(text).toLowerCase().replace(/\s+/g, ' ');
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface RawAIQuestion {
  question?: string;
  workings?: string;
  correct_answer?: string;
  distractors?: string[];
  options?: string[];
  answer?: number;
  explanation?: string;
}

interface ValidatedQuestion {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
}

function buildVerifiedQuestion(raw: RawAIQuestion): ValidatedQuestion | null {
  const questionText = String(raw.question ?? '').trim();
  if (!questionText) return null;

  let correctText = stripOptionPrefix(raw.correct_answer ?? '');
  let distractors: string[] = [];

  if (correctText && Array.isArray(raw.distractors) && raw.distractors.length >= 3) {
    const seen = new Set<string>([normalizeForCompare(correctText)]);
    for (const d of raw.distractors) {
      const cleaned = stripOptionPrefix(d);
      const norm = normalizeForCompare(cleaned);
      if (cleaned && !seen.has(norm)) {
        seen.add(norm);
        distractors.push(cleaned);
      }
      if (distractors.length === 3) break;
    }
  } else if (Array.isArray(raw.options) && raw.options.length === 4) {
    // Fallback if model returned options + answer/correct_answer
    const cleanedOptions = raw.options.map(stripOptionPrefix);
    let correctIdx = typeof raw.answer === 'number' && raw.answer >= 0 && raw.answer <= 3 ? raw.answer : -1;

    if (correctText) {
      const matchedIdx = cleanedOptions.findIndex(
        (opt) => normalizeForCompare(opt) === normalizeForCompare(correctText)
      );
      if (matchedIdx !== -1) correctIdx = matchedIdx;
    }

    if (correctIdx === -1) return null;
    correctText = cleanedOptions[correctIdx];
    const seen = new Set<string>([normalizeForCompare(correctText)]);
    for (let i = 0; i < cleanedOptions.length; i++) {
      if (i === correctIdx) continue;
      const opt = cleanedOptions[i];
      const norm = normalizeForCompare(opt);
      if (opt && !seen.has(norm)) {
        seen.add(norm);
        distractors.push(opt);
      }
    }
  }

  if (!correctText || distractors.length < 3) {
    return null;
  }

  // Programmatically shuffle options and derive exact index so answer index is 100% accurate
  const combined = [
    { text: correctText, isCorrect: true },
    ...distractors.slice(0, 3).map((text) => ({ text, isCorrect: false })),
  ];
  const shuffled = fisherYatesShuffle(combined);
  const answerIndex = shuffled.findIndex((item) => item.isCorrect);

  if (answerIndex < 0 || answerIndex > 3) return null;

  const explanationText = String(raw.explanation || raw.workings || '').trim();

  return {
    question: questionText,
    options: shuffled.map((item) => item.text),
    answer: answerIndex,
    explanation: explanationText || `The correct answer is ${correctText}.`,
  };
}

async function callOpenAIWithFallback(
  apiKey: string,
  messages: Array<{ role: string; content: string }>,
  temperature: number,
  maxTokens: number
) {
  let lastError = 'Unknown OpenAI API error';

  for (const model of MODEL_CANDIDATES) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return { data, modelUsed: model };
    }

    const errorText = await response.text();
    lastError = `${model} (${response.status}): ${errorText}`;
    console.warn(`OpenAI call failed for ${model}:`, response.status, errorText);

    // Retry next model candidate only on model-unavailable / 404 / 400 model errors
    if (response.status !== 404 && response.status !== 400) {
      throw new Error(`OpenAI API error: ${response.status}`);
    }
  }

  throw new Error(lastError);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const {
      subject,
      durationSeconds,
      hostStreak,
      difficulty: requestedDifficulty,
      questionCount: requestedCount,
      avoidQuestions = [],
    } = await req.json();

    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      throw new Error('Subject is required');
    }

    const cleanSubject = subject.trim();
    const is4MinMode = durationSeconds === 240;
    const difficulty = getDifficultyFromStreak(hostStreak || 0, is4MinMode, requestedDifficulty);
    const questionCount = getQuestionCount(durationSeconds || 120, requestedCount);
    const isCalculation = isCalculationSubject(cleanSubject);

    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY') || Deno.env.get('OPENAI_API_KEY1');
    if (!OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const sessionNonce = crypto.randomUUID().slice(0, 8);
    const currentYear = new Date().getUTCFullYear();
    const varietyLens = VARIETY_LENSES[Math.floor(Math.random() * VARIETY_LENSES.length)];

    console.log(
      `Generating fresh challenge questions: subject="${cleanSubject}", count=${questionCount}, difficulty=${difficulty}, calc=${isCalculation}, seed=${sessionNonce}`
    );

    const calculationInstructions = isCalculation
      ? `
CALCULATION & ACCURACY PROTOCOL (MANDATORY):
- Every numerical problem MUST have clean, unambiguous given values and ONE mathematically exact result.
- In "workings", write out the formula, substitute EVERY number, perform the arithmetic step by step, and DOUBLE-CHECK the final number and units BEFORE writing "correct_answer".
- Ensure "correct_answer" equals the EXACT final value from your checked "workings" (including units where applicable).
- Make the 3 "distractors" reflect realistic student mistakes (e.g. sign error, missing factor of 2, wrong unit conversion) that are STRICTLY DIFFERENT from "correct_answer".
- Format math using standard Markdown KaTeX dollar delimiters ($...$ for inline math, e.g. $v = 12\\text{ m/s}$, $x^2 - 5x + 6 = 0$, $\\frac{3}{4}$). Do NOT use \\(...\\) or \\[...\\].`
      : `
FACTUAL ACCURACY PROTOCOL (MANDATORY):
- Verify every single fact, date, definition, law, or quote inside "workings" BEFORE writing "correct_answer".
- Avoid ambiguous or opinion-based questions where more than one option could be argued correct.
- Ensure "correct_answer" is indisputably the ONLY right answer and all 3 "distractors" are clearly false yet plausible.`;

    const avoidBlock =
      Array.isArray(avoidQuestions) && avoidQuestions.length > 0
        ? `\nDO NOT repeat or closely paraphrase any of these previously used questions:\n${avoidQuestions
            .slice(0, 20)
            .map((q: string, i: number) => `${i + 1}. ${String(q).slice(0, 140)}`)
            .join('\n')}\n`
        : '';

    const difficultyGuide: Record<string, string> = {
      easy: 'Foundational syllabus concepts, clear wording, quick 1-step reasoning or recall.',
      medium: 'WAEC/JAMB/undergraduate standard, 1–2 step application and solid conceptual understanding.',
      hard: 'Challenging competitive exam level, multi-step reasoning, subtle distinctions, and applied problems.',
      expert: 'Olympiad / university honours level, deep synthesis, multi-step derivations, and high-precision distractors.',
    };

    const systemPrompt = `You are a senior Nigerian & international examination item writer (WAEC, JAMB, university Olympiad standard) creating a fresh multiplayer quiz battle set in ${currentYear}.

CRITICAL ACCURACY & FRESHNESS RULES:
1. Generate EXACTLY ${questionCount} brand-new, non-repetitive multiple-choice questions on "${cleanSubject}" at "${difficulty}" difficulty (${difficultyGuide[difficulty] || difficultyGuide.medium}).
2. FRESHNESS & ANTI-CLICHÉ:
   - Session seed: ${sessionNonce}. Focus angle for this match: ${varietyLens}.
   - Every question in the set MUST cover a DIFFERENT subtopic/concept within "${cleanSubject}".
   - Avoid overused textbook clichés (e.g., do NOT reuse tired defaults like "powerhouse of the cell", "5 kg at 10 m/s kinetic energy", "capital of France", or generic repeated intro questions).
   - For current affairs, technology, economics, or contemporary topics, reflect accurate up-to-date ${currentYear} knowledge (do NOT treat outdated pre-2023 facts as current).
3. ZERO WRONG-ANSWER GUARANTEE:
   - You MUST solve and verify each question in the "workings" field FIRST.
   - Put ONLY the single verified right answer in "correct_answer" (never prefix with "A." or "B.").
   - Put EXACTLY 3 distinct, strictly incorrect but plausible wrong options in "distractors" (never prefix with "A.", "B.", etc., and never use "All of the above" / "None of the above").
   - Double-check that "correct_answer" matches the final conclusion of "explanation" 100%.
${calculationInstructions}
${avoidBlock}
OUTPUT FORMAT — Return ONLY a valid JSON object matching this exact schema:
{
  "questions": [
    {
      "question": "Clear, self-contained question text",
      "workings": "Internal step-by-step verification proving the exact answer",
      "correct_answer": "The single verified correct answer text",
      "distractors": ["Plausible wrong answer 1", "Plausible wrong answer 2", "Plausible wrong answer 3"],
      "explanation": "Concise, student-friendly explanation proving why the correct_answer is right"
    }
  ]
}`;

    const userPrompt = `Create ${questionCount} fresh, verified, high-accuracy ${difficulty}-level competitive quiz questions on "${cleanSubject}" (seed ${sessionNonce}). Every single question must have a verified correct_answer that agrees 100% with your workings and explanation.`;

    const { data, modelUsed } = await callOpenAIWithFallback(
      OPENAI_API_KEY,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      isCalculation ? 0.55 : 0.85,
      Math.min(8000, Math.max(3500, questionCount * 420))
    );

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('No content returned by AI model');
    }

    let parsed: { questions?: RawAIQuestion[] } | RawAIQuestion[];
    try {
      const cleanContent = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      parsed = JSON.parse(cleanContent);
    } catch (parseErr) {
      console.error('Failed to parse AI JSON:', content.slice(0, 1000));
      throw new Error('Failed to parse generated questions');
    }

    const rawList: RawAIQuestion[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
        ? parsed.questions
        : [];

    const verifiedQuestions: ValidatedQuestion[] = [];
    const seenQuestions = new Set<string>();

    for (const raw of rawList) {
      const built = buildVerifiedQuestion(raw);
      if (!built) continue;
      const qKey = normalizeForCompare(built.question);
      if (seenQuestions.has(qKey)) continue;
      seenQuestions.add(qKey);
      verifiedQuestions.push(built);
    }

    if (verifiedQuestions.length === 0) {
      throw new Error('AI returned no valid verified questions');
    }

    const finalQuestions = verifiedQuestions.slice(0, questionCount);

    console.log(
      `Generated ${finalQuestions.length}/${questionCount} verified questions via ${modelUsed} (seed=${sessionNonce})`
    );

    return new Response(
      JSON.stringify({
        questions: finalQuestions,
        difficulty,
        questionCount: finalQuestions.length,
        isCalculation,
        model: modelUsed,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Error in generate-challenge-questions:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Failed to generate questions' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
