import { supabase } from '@/integrations/supabase/client';
import {
  OPENSTAX_100L_PLUS_COURSES,
  OpenStaxCourseSeed,
  UniversityLevel,
} from '@/data/openstaxCourses';
import { NIGERIAN_UNIVERSITY_COURSES } from '@/data/nigerianCourses';

interface LiveOpenStaxBook {
  id: number;
  slug: string;
  title: string;
  subjects?: string[];
  subject_categories?: string[];
  pdf_url?: string;
  webview_rex_link?: string | null;
  cover_url?: string | null;
}

export interface UploadOpenStaxProgress {
  completed: number;
  total: number;
  currentTitle: string;
}

export interface UploadOpenStaxResult {
  uploaded: number;
  skipped: number;
  failed: number;
  errors: string[];
}

function inferLevelAndCode(book: LiveOpenStaxBook, indexOffset: number): {
  level: UniversityLevel;
  code: string;
  department: string;
  subject: string;
} {
  const titleLower = book.title.toLowerCase();
  const primarySubject = book.subjects?.[0] || 'General Studies';

  let level: UniversityLevel = '100 Level';
  if (
    titleLower.includes('volume 3') ||
    titleLower.includes('organic chemistry') ||
    titleLower.includes('neuroscience') ||
    titleLower.includes('pharmacology') ||
    titleLower.includes('finance') ||
    titleLower.includes('data science') ||
    titleLower.includes('ethics') ||
    titleLower.includes('business law')
  ) {
    level = '300 Level';
  } else if (
    titleLower.includes('additive manufacturing') ||
    titleLower.includes('medical-surgical') ||
    titleLower.includes('psychiatric') ||
    titleLower.includes('intellectual property')
  ) {
    level = '400 Level';
  } else if (
    titleLower.includes('volume 2') ||
    titleLower.includes('microbiology') ||
    titleLower.includes('anatomy') ||
    titleLower.includes('nursing') ||
    titleLower.includes('management') ||
    titleLower.includes('marketing') ||
    titleLower.includes('macroeconomics') ||
    titleLower.includes('entrepreneurship')
  ) {
    level = '200 Level';
  }

  const levelPrefix = level.charAt(0);
  const deptCodeMap: Record<string, string> = {
    Math: 'MTH',
    'Computer Science': 'CSC',
    Science: 'SCI',
    Nursing: 'NSC',
    Business: 'BUS',
    'Social Sciences': 'SSC',
    Humanities: 'HUM',
    'General Studies (GST)': 'GST',
  };

  const prefix = deptCodeMap[primarySubject] || 'GEN';
  const num = String((indexOffset % 89) + 10).padStart(2, '0');

  return {
    level,
    code: `${prefix} ${levelPrefix}${num}`,
    department: book.subject_categories?.[0] || primarySubject,
    subject: primarySubject,
  };
}

export class OpenStaxService {
  /**
   * Returns all verified 100 Level upward OpenStax courses, optionally refreshing
   * newly published live books via the openstax-catalog edge function.
   */
  static async getCollegeCourses(refreshLive = false): Promise<{
    courses: OpenStaxCourseSeed[];
    source: 'curated' | 'live';
  }> {
    const baseCourses = [...NIGERIAN_UNIVERSITY_COURSES, ...OPENSTAX_100L_PLUS_COURSES];
    const curatedById = new Map(baseCourses.map((c) => [c.openstaxId, c]));

    if (!refreshLive) {
      return { courses: baseCourses, source: 'curated' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('openstax-catalog');
      if (error || !data?.success || !Array.isArray(data.books)) {
        return { courses: baseCourses, source: 'curated' };
      }

      const merged = new Map<number, OpenStaxCourseSeed>(curatedById);
      let extraIdx = 1;

      for (const liveBook of data.books as LiveOpenStaxBook[]) {
        if (!liveBook.pdf_url) continue;

        const existing = merged.get(liveBook.id);
        if (existing) {
          merged.set(liveBook.id, {
            ...existing,
            file_url: liveBook.pdf_url,
            webview_url: liveBook.webview_rex_link || existing.webview_url,
            cover_url: liveBook.cover_url || existing.cover_url,
          });
          continue;
        }

        const inferred = inferLevelAndCode(liveBook, extraIdx++);
        const webUrl = liveBook.webview_rex_link || `https://openstax.org/details/${liveBook.slug}`;
        const topics = (liveBook.subject_categories || []).filter(Boolean).join(', ');
        const fileContent = [
          `${liveBook.title} (${inferred.code}) — ${inferred.level} University Course`,
          `Subject Area: ${inferred.subject} | Department: ${inferred.department}`,
          topics ? `Topics: ${topics}` : '',
          '',
          `Official OpenStax Reader: ${webUrl}`,
          `Direct OpenStax Textbook PDF: ${liveBook.pdf_url}`,
          'Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
        ]
          .filter((l) => l !== undefined)
          .join('\n');

        merged.set(liveBook.id, {
          openstaxId: liveBook.id,
          slug: liveBook.slug,
          course_name: liveBook.title,
          course_code: inferred.code,
          course_title: `${inferred.level} • ${inferred.subject}`,
          level: inferred.level,
          subject: inferred.subject,
          department: inferred.department,
          institution: 'Nigerian Universities OER (NUC)',
          file_url: liveBook.pdf_url,
          webview_url: webUrl,
          cover_url: liveBook.cover_url || null,
          description: `${liveBook.title} textbook adapted for Nigerian university curriculum (${inferred.subject}).`,
          file_content: fileContent,
        });
      }

      const sorted = Array.from(merged.values()).sort(
        (a, b) => a.level.localeCompare(b.level) || a.course_code.localeCompare(b.course_code)
      );

      return { courses: sorted, source: 'live' };
    } catch (err) {
      console.warn('Live OpenStax refresh failed, falling back to curated catalog:', err);
      return { courses: baseCourses, source: 'curated' };
    }
  }

  /**
   * Batch-uploads selected OpenStax 100L+ courses into `course_materials`,
   * skipping courses that already exist by course_code or file_url.
   */
  static async uploadCoursesToDatabase(params: {
    courses: OpenStaxCourseSeed[];
    existingMaterials: Array<{ course_code: string; file_url: string; course_name: string }>;
    uploadedBy?: string | null;
    onProgress?: (progress: UploadOpenStaxProgress) => void;
  }): Promise<UploadOpenStaxResult> {
    const existingCodes = new Set(params.existingMaterials.map((m) => m.course_code.toUpperCase().trim()));
    const existingUrls = new Set(params.existingMaterials.map((m) => m.file_url.trim()));

    let uploaded = 0;
    let skipped = 0;
    let failed = 0;
    const errors: string[] = [];

    const toInsert = params.courses.filter((course) => {
      const codeMatch = existingCodes.has(course.course_code.toUpperCase().trim());
      const urlMatch = existingUrls.has(course.file_url.trim());
      if (codeMatch || urlMatch) {
        skipped++;
        return false;
      }
      return true;
    });

    const BATCH_SIZE = 10;
    for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
      const chunk = toInsert.slice(i, i + BATCH_SIZE);
      params.onProgress?.({
        completed: i,
        total: toInsert.length,
        currentTitle: chunk[0]?.course_name || '',
      });

      const rows = chunk.map((course) => ({
        course_name: course.course_name,
        course_code: course.course_code.toUpperCase(),
        course_title: course.course_title,
        file_url: course.file_url,
        file_content: course.file_content,
        institution: course.institution,
        department: course.department,
        uploaded_by: params.uploadedBy || null,
      }));

      const { error } = await supabase.from('course_materials').insert(rows);

      if (error) {
        failed += chunk.length;
        errors.push(error.message);
      } else {
        uploaded += chunk.length;
      }
    }

    params.onProgress?.({
      completed: toInsert.length,
      total: toInsert.length,
      currentTitle: 'Complete',
    });

    return { uploaded, skipped, failed, errors };
  }
}
