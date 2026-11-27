import { jsPDF } from 'jspdf';

export interface CoursePdfInput {
  course_code?: string | null;
  course_name?: string | null;
  title?: string | null;
  course_title?: string | null;
  department?: string | null;
  institution?: string | null;
  file_content?: string | null;
}

/**
 * Generates a formatted textbook-style PDF Blob for a course using jsPDF.
 * Works completely offline on the user's device.
 */
export function generateCourseTextbookPdfBlob(course: CoursePdfInput): Blob {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;

  const courseCode = (course.course_code || 'COURSE').toUpperCase();
  const courseName = course.course_name || course.title || 'University Course Material';
  const courseTitle = course.course_title || '100 Level+ University Curriculum';
  const department = course.department || 'General Studies';
  const institution = course.institution || 'Nigerian Universities Curriculum (NUC CCMAS)';

  // Textbook-style top cover banner
  doc.setFillColor(16, 85, 65);
  doc.rect(0, 0, pageWidth, 42, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`${courseCode}  •  ${courseTitle.toUpperCase()}`, margin, 14);

  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(courseName, maxWidth) as string[];
  doc.text(titleLines.slice(0, 2), margin, 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${department}  |  ${institution}`, margin, 37);

  let y = 52;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  const rawContent = (course.file_content || '').trim();
  const paragraphs = rawContent
    ? rawContent.split(/\r?\n/)
    : [
        `${courseCode}: ${courseName}`,
        `Department: ${department}`,
        `Level & Curriculum: ${courseTitle}`,
      ];

  for (const rawLine of paragraphs) {
    const line = rawLine.trim();
    if (!line) {
      y += 3;
      continue;
    }

    const isSectionHeader =
      /^(COURSE:|CORE CURRICULUM|CHAPTER\s+\d+|MODULE\s+\d+|SECTION\s+\d+|UNIT\s+\d+|FUNDAMENTAL CONCEPTS)/i.test(
        line
      ) ||
      (line.endsWith(':') && line.length <= 70);

    if (isSectionHeader) {
      ensureSpace(12);
      y += 2;
      doc.setFillColor(240, 247, 244);
      doc.rect(margin - 1, y - 4.5, maxWidth + 2, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(16, 85, 65);
      const wrappedHeader = doc.splitTextToSize(line, maxWidth) as string[];
      doc.text(wrappedHeader, margin, y);
      y += wrappedHeader.length * 5.5 + 2;
      continue;
    }

    const isBullet = line.startsWith('- ') || line.startsWith('• ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    doc.setTextColor(35, 35, 35);

    const indent = isBullet ? 4 : 0;
    const textLines = doc.splitTextToSize(line, maxWidth - indent) as string[];

    for (const chunkLine of textLines) {
      ensureSpace(6);
      doc.text(chunkLine, margin + indent, y);
      y += 5.1;
    }
    y += 1.2;
  }

  // Add textbook page footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 220, 220);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 110, 110);
    doc.text(`${courseCode} — ${courseName}`, margin, pageHeight - 8);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  return doc.output('blob');
}

export function downloadGeneratedCoursePdf(course: CoursePdfInput): void {
  const blob = generateCourseTextbookPdfBlob(course);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeCode = (course.course_code || 'course').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeName = (course.course_name || course.title || 'material')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 45);
  a.href = url;
  a.download = `${safeCode}_${safeName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
