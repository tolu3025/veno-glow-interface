-- Seed 100 Level upward OpenStax university courses from https://openstax.org/subjects
-- Also ensure admin/superadmin policies cover course_materials management cleanly.

DROP POLICY IF EXISTS "Admins can manage course materials" ON public.course_materials;
CREATE POLICY "Admins can manage course materials"
ON public.course_materials
FOR ALL
TO authenticated
USING (
  (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
      AND user_roles.role IN ('admin'::app_role, 'superadmin'::app_role)
  )
)
WITH CHECK (
  (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
      AND user_roles.role IN ('admin'::app_role, 'superadmin'::app_role)
  )
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Accounting, Volume 1: Financial Accounting',
  'ACC 101',
  '100 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-financial-accounting_-_WEB.pdf',
  'Principles of Accounting, Volume 1: Financial Accounting (ACC 101) — 100 Level University Course
Subject Area: Business | Department: Accounting
Topics: Accounting and Finance

Course Overview:
Principles of Accounting is designed to meet the scope and sequence requirements of a two-semester accounting course that covers the fundamentals of financial and managerial accounting. Due to the comprehensive nature of the material, we are offering the book in two volumes. This book is specifically designed to appeal to both accounting and non-accounting majors, exposing students to the core concepts of accounting in familiar ways to build a strong foundation that can be applied across business fields. Each chapter opens with a relatable real-life scenario for todayâs college student. Thoughtfully designed examples are presented throughout each chapter, allowing students to build on emerging accounting knowledge. Concepts are further reinforced through applicable connections to more detailed business processes. Students are immersed in the âwhyâ as well as the âhowâ aspects of accounting in order to reinforce concepts and promote comprehension over rote memorization.

Official OpenStax Reader: https://openstax.org/books/principles-financial-accounting/pages/1-why-it-matters
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-financial-accounting_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Accounting'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ACC 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-financial-accounting_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Anthropology',
  'ANT 101',
  '100 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/IntroductiontoAnthropology-WEB.pdf',
  'Introduction to Anthropology (ANT 101) — 100 Level University Course
Subject Area: Social Sciences | Department: Anthropology
Topics: Anthropology

Course Overview:
Designed to meet the scope and sequence of your course, OpenStax Introduction to Anthropology is a four-field text integrating diverse voices, engaging field activities, and meaningful themes like Indigenous experiences and social inequality to engage students and enrich learning. The text showcases the historical context of the discipline, with a strong focus on anthropology as a living and evolving field. There is significant discussion of recent efforts to make the field more diverseâin its practitioners, in the questions it asks, and in the applications of anthropological research to address contemporary challenges. In addressing social inequality, the text drives readers to consider the rise and impact of social inequalities based on forms of identity and difference (such as gender, ethnicity, race, and class) as well as oppression and discrimination. The contributors to and dangers of socioeconomic inequality are fully addressed, and the role of inequality in social dysfunction, disruption, and change is noted. If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/introduction-anthropology/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/IntroductiontoAnthropology-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Anthropology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ANT 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/IntroductiontoAnthropology-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Astronomy 2e',
  'AST 101',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/astronomy-2e_-_WEB.pdf',
  'Astronomy 2e (AST 101) — 100 Level University Course
Subject Area: Science | Department: Physics & Astronomy
Topics: Astronomy

Course Overview:
Designed to meet the scope and sequence of your course, Astronomy 2e is written in clear non-technical language, with the occasional touch of humor and a wide range of clarifying illustrations. It has many analogies drawn from everyday life to help non-science majors appreciate, on their own terms, what our modern exploration of the universe is revealing. The book can be used for either a one-semester or two-semester introductory course. The second edition has been updated according to new exploration and discoveries. The second edition also includes a significant amount of new art and images. The first edition of Astronomy by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/astronomy-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/astronomy-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Physics & Astronomy'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('AST 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/astronomy-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Concepts of Biology',
  'BIO 101',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Concepts-Biology_-_WEB.pdf',
  'Concepts of Biology (BIO 101) — 100 Level University Course
Subject Area: Science | Department: Biological Sciences
Topics: Biology

Course Overview:
Concepts of Biology is designed for the typical introductory biology course for nonmajors, covering standard scope and sequence requirements. The text includes interesting applications and conveys the major themes of biology, with content that is meaningful and easy to understand. The book is designed to demonstrate biology concepts and to promote scientific literacy.

Official OpenStax Reader: https://openstax.org/books/concepts-biology/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Concepts-Biology_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Biological Sciences'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BIO 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Concepts-Biology_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Biology 2e',
  'BIO 102',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Biology-2e_-_WEB.pdf',
  'Biology 2e (BIO 102) — 100 Level University Course
Subject Area: Science | Department: Biological Sciences
Topics: Biology

Course Overview:
Biology 2e is designed to cover the scope and sequence requirements of a typical two-semester biology course for science majors. The text provides comprehensive coverage of foundational research and core biology concepts through an evolutionary lens. Biology includes rich features that engage students in scientific inquiry, highlight careers in the biological sciences, and offer everyday applications. The book also includes various types of practice and homework questions that help students understandâand applyâkey concepts. The 2nd edition has been revised to incorporate clearer, more current, and more dynamic explanations, while maintaining the same organization as the first edition. Art and illustrations have been substantially improved, and the textbook features additional assessments and related resources. The first edition of Biology by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/biology-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Biology-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Biological Sciences'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BIO 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Biology-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Business 2e',
  'BUS 101',
  '100 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Business_2e_-_WEB.pdf',
  'Introduction to Business 2e (BUS 101) — 100 Level University Course
Subject Area: Business | Department: Business Administration
Topics: Introduction to Business

Course Overview:
Introduction to Business 2e provides a strong, multidimensional foundation in the concepts, skills, and real-world examples of contemporary business. Welcoming and relevant narratives support students as they engage in core themes such as decision making, ethics, customer satisfaction, entrepreneurship, global business, and managing technological and societal changes. The material includes hundreds of current business examples from a range of industries and geographic locations. Extensive illustrations, case studies, review materials, and assessments offer instructors and learners the tools needed to develop a deep, practical understanding. The outcome is a balanced approach to the theory and application of business concepts, with attention to the knowledge and skills necessary for success in further studies and careers. The Second Edition was written with extensive input from faculty, industry experts, and students. Revisions focus on currency, emerging technologies, changing business practices, and evolving legal and ethical dynamics. The authors emphasize course-wide themes, including the impacts and implications of artificial intelligence, the changing nature of the workplace, and new approaches to team dynamics. A detailed transition guide is available in the instructor resources. Introduction to Business 2e is supported by instructor ancillaries, and is available in OpenStax Assignable. As described in OpenStaxâs accessibility statement and related documentation, we focus on inclusive development and detailed evaluation to ensure that our platforms and course materials meet relevant WCAG guidelines.

Official OpenStax Reader: https://openstax.org/books/introduction-business-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Business_2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Business Administration'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BUS 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Business_2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Chemistry 2e',
  'CHM 101',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-2e_-_WEB.pdf',
  'Chemistry 2e (CHM 101) — 100 Level University Course
Subject Area: Science | Department: Chemistry
Topics: Chemistry

Course Overview:
Chemistry 2e is designed to meet the scope and sequence requirements of the two-semester general chemistry course. The textbook provides an important opportunity for students to learn the core concepts of chemistry and understand how those concepts apply to their lives and the world around them. The book also includes a number of innovative features, including interactive exercises and real-world applications, designed to enhance student learning. The second edition has been revised to incorporate clearer, more current, and more dynamic explanations, while maintaining the same organization as the first edition. Substantial improvements have been made in the figures, illustrations, and example exercises that support the text narrative. Changes made in Chemistry 2e are described in the preface to help instructors transition to the second edition. The first edition of Chemistry by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/chemistry-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Chemistry'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CHM 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Chemistry: Atoms First 2e',
  'CHM 102',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-atoms-first-2e_-_WEB.pdf',
  'Chemistry: Atoms First 2e (CHM 102) — 100 Level University Course
Subject Area: Science | Department: Chemistry
Topics: Chemistry

Course Overview:
Chemistry: Atoms First 2e is a peer-reviewed, openly licensed introductory textbook produced through a collaborative publishing partnership between OpenStax and the University of Connecticut and UConn Undergraduate Student Government Association. This text is an atoms-first adaptation of OpenStax Chemistry 2e . The intention of âatoms-firstâ involves a few basic principles: first, it introduces atomic and molecular structure much earlier than the traditional approach, and it threads these themes through subsequent chapters. This approach may be chosen as a way to delay the introduction of material such as stoichiometry that students traditionally find abstract and difficult, thereby allowing students time to acclimate their study skills to chemistry. Additionally, it gives students a basis for understanding the application of quantitative principles to the chemistry that underlies the entire course. It also aims to center the study of chemistry on the atomic foundation that many will expand upon in a later course covering organic chemistry, easing that transition when the time arrives. The second edition has been revised to incorporate clearer, more current, and more dynamic explanations, while maintaining the same organization as the first edition. Substantial improvements have been made in the figures, illustrations, and example exercises that support the text narrative. The first edition of Chemistry: Atoms First by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/chemistry-atoms-first-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-atoms-first-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Chemistry'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CHM 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/chemistry-atoms-first-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Computer Science',
  'CSC 101',
  '100 Level • Computer Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_To_Computer_Science_-_WEB.pdf',
  'Introduction to Computer Science (CSC 101) — 100 Level University Course
Subject Area: Computer Science | Department: Computer Science
Topics: Foundations of Computer Science

Course Overview:
Introduction to Computer Science provides a comprehensive foundation in core computer science concepts and principles, aligning with the scope and sequence of most introductory computer science courses. The offering serves as an engaging entry point for students pursuing diverse fields of study and employment, including computer science, business, engineering, data science, social sciences, and related disciplines. By addressing a broad learner audienceâranging from computer science majors to non-majorsâthe book offers a thorough introduction to computational thinking and its applications across multiple domains. Introduction to Computer Science is designed to be both interactive and practical, focusing on real-world applications that showcase how core computer science concepts can be used to solve complex problems. Students will explore foundational concepts, such as algorithms, data structures, computer systems organization, and software development, using an array of engaging, hands-on activities. Introduction to Computer Scienc e also includes advanced topics such as machine learning, cybersecurity, and cloud computing, ensuring students have a solid foundation for continued study and future professional success. The offering integrates meaningful learning experiences through chapter-based scenarios, problem-solving exercises, embedded coding activities, and project-based assessments that encourage students to apply what they learn in authentic contexts. The material also includes an array of industry insights and explorations of emerging technology trends in order to provide a holistic approach to learning that extends beyond theory.

Official OpenStax Reader: https://openstax.org/books/introduction-computer-science/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_To_Computer_Science_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Computer Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CSC 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_To_Computer_Science_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Python Programming',
  'CSC 102',
  '100 Level • Computer Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Python_Programming-WEB.pdf',
  'Introduction to Python Programming (CSC 102) — 100 Level University Course
Subject Area: Computer Science | Department: Computer Science
Topics: Python Programming

Course Overview:
Introduction to Python Programming provides a comprehensive foundation in programming concepts and skills, and it is aligned to the scope of most introductory courses. A wide array of scenarios, contexts, and problems reflect programming applications in many disciplines and careers. The offering is suitable for a diverse learner audience, including those pursuing computer science, business, science, social science, statistics, data science, and related areas of study and employment. Introduction to Python Programming is an interactive offering that teaches basic programming concepts, problem-solving skills, and the Python language using hands-on activities. The resource includes a unique, integrated code runner through which students can immediately apply what they learn to check their understanding. Embedded videos, critical thinking exercises, and explorations of external programming tools and activities all contribute to a meaningful and supportive learning experience.

Official OpenStax Reader: https://openstax.org/books/introduction-python-programming/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Python_Programming-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Computer Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CSC 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Python_Programming-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Economics 3e',
  'ECN 101',
  '100 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-economics-3e_-_WEB.pdf',
  'Principles of Economics 3e (ECN 101) — 100 Level University Course
Subject Area: Business | Department: Economics
Topics: Economics, Economics

Course Overview:
Principles of Economics 3e covers the scope and sequence of most introductory economics courses. The third edition takes a balanced approach to the theory and application of economics concepts. The text uses conversational language and ample illustrations to explore economic theories, and provides a wide array of examples using both fictional and real-world scenarios. The third edition has been carefully and thoroughly updated to reflect current data and understanding, as well as to provide a deeper background in diverse contributors and their impacts on economic thought and analysis. For example, the third edition highlights the research and views of a broader group of economists. Brief references and deeply explored socio-political examples have been updated to showcase the critical â and sometimes unnoticed â ties between economic developments and topics relevant to students. A fuller list of changes made in Principles of Economics 3e are described in the preface and the transition guide to help instructors transition to the third edition. The second edition of Principles of Economics by OpenStax is available in web view here . OpenStax is retiring Principles of Microeconomics and Principles of Macroeconomics for AP 2e textbooks because they are outdated. We recommend that Advanced Placement instructors and students use the college-level textbooks.

Official OpenStax Reader: https://openstax.org/books/principles-economics-3e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-economics-3e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Economics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ECN 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-economics-3e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Microeconomics 3e',
  'ECN 102',
  '100 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-microeconomics-3e_-_WEB.pdf',
  'Principles of Microeconomics 3e (ECN 102) — 100 Level University Course
Subject Area: Business | Department: Economics
Topics: Economics, Economics

Course Overview:
Principles of Microeconomics 3e covers the scope and sequence of most one semester introductory microeconomics courses. The third edition takes a balanced approach to the theory and application of microeconomics concepts. The text uses conversational language and ample illustrations to explore economic theories, and provides a wide array of examples using both fictional and real-world applications. The third edition has been carefully and thoroughly updated to reflect recent developments, as well as to provide a deeper background in diverse contributors and their impacts on economic thought and analysis. For example, the third edition highlights the research and views of a broader group of economists. A fuller list of changes made in Principles of Microeconomics 3e are described in the preface and the transition guide to help instructors transition to the third edition. The second edition of Principles of Microeconomics by OpenStax is available in web view here . OpenStax is retiring Principles of Microeconomics and Principles of Macroeconomics for AP 2e textbooks because they are outdated. We recommend that Advanced Placement instructors and students use the college-level textbooks.

Official OpenStax Reader: https://openstax.org/books/principles-microeconomics-3e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-microeconomics-3e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Economics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ECN 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-microeconomics-3e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Writing Guide with Handbook',
  'ENG 101',
  '100 Level • Humanities',
  'https://assets.openstax.org/oscms-prodcms/media/documents/WritingGuide-WEB.pdf',
  'Writing Guide with Handbook (ENG 101) — 100 Level University Course
Subject Area: Humanities | Department: English & Communication
Topics: Writing Guide with Handbook

Course Overview:
Writing Guide with Handbook aligns to the goals, topics, and objectives of many first-year writing and composition courses. It is organized according to relevant genres, and focuses on the writing process, effective writing practices or strategiesâincluding graphic organizers, writing frames, and word banks to support visual learningâand conventions of usage and style. The text includes an editing and documentation handbook, which provides information on grammar and mechanics, common usage errors, and citation styles. Writing Guide with Handbook breaks down barriers in the field of composition by offering an inviting and inclusive approach to students of all intersectional identities. To meet this goal, the text creates a reciprocal relationship between everyday rhetoric and the evolving world of academia. Writing Guide with Handbook builds on studentsâ life experiences and their participation in rhetorical communities within the familiar contexts of personal interaction and social media. The text seeks to extend these existing skills by showing students how to construct a variety of compelling compositions in a variety of formats, situations, and contexts. The authors conceived and developed Writing Guide with Handbook in 2020; its content and learning experiences reflect the instructional, societal, and individual challenges students have faced. The authors invite students and instructors to practice invitational discussions even as they engage in verbal and written argument. Instructors will be empowered to emphasize meaning and voice and to teach empathy as a rhetorical strategy. Students will be empowered to negotiate their identities and their cultures through language as they join us in writing, discovering, learning, and creating. If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/writing-guide/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/WritingGuide-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'English & Communication'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ENG 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/WritingGuide-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'College Success',
  'GST 101',
  '100 Level • College Success',
  'https://assets.openstax.org/oscms-prodcms/media/documents/college-success_-_WEB.pdf',
  'College Success (GST 101) — 100 Level University Course
Subject Area: College Success | Department: General Studies
Topics: College Success

Course Overview:
OpenStax College Success is a comprehensive and contemporary resource that serves First Year Experience, Student Success, and College Transition courses. Developed with the support of hundreds of faculty and coordinators, the book addresses the evolving challenges and opportunities of todayâs diverse students. Engagement, self-analysis, personal responsibility, and student support are reflected throughout the material. College Success also includes an array of student surveys and opinion polls, and OpenStax will regularly provide the results to adopting faculty. Based on OpenStaxâs open (CC BY-NC-SA) license and its wide array of formats, faculty may remix and reuse these elements according to their approach. OpenStax textbooks are always free online, and as a PDF. Robust instructor ancillaries will include lecture slides, an instructor resource manual, a test bank, and other resources.

Official OpenStax Reader: https://openstax.org/books/college-success/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/college-success_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'General Studies'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/college-success_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'College Success Concise',
  'GST 102',
  '100 Level • College Success',
  'https://assets.openstax.org/oscms-prodcms/media/documents/college-success-concise_-_WEB.pdf',
  'College Success Concise (GST 102) — 100 Level University Course
Subject Area: College Success | Department: General Studies
Topics: College Success

Course Overview:
OpenStax College Success Concise serves First Year Experience, Student Success, and College Transition courses, and can also be used as a supplementary resource in courses across the curriculum. With the input of hundreds of instructors and academic success experts, the authors carefully prioritized the most critical topics to align to briefer courses. The offering covers material such as college culture, time management, mindset, study skills, test preparation, financial literacy, health, and planning for the future. While much of the material is very similar to the original College Success book, this version was holistically edited and updated. Users will see additions such as a new section on group work and greatly expanded coverage of stress management and wellbeing. While College Success Concise is a self-contained work with a logical flow and narrative, our open (CC BY-NC-SA) license and multiple formats allow instructors and students to utilize content from the original College Success text, as well. Ancillaries such as the Instructorâs Manual, Test Bank, and Lecture Slides will specifically support College Success Concise .

Official OpenStax Reader: https://openstax.org/books/college-success-concise/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/college-success-concise_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'General Studies'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/college-success-concise_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'World History, Volume 1: to 1500',
  'HIS 101',
  '100 Level • Humanities',
  'https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_1-WEB.pdf',
  'World History, Volume 1: to 1500 (HIS 101) — 100 Level University Course
Subject Area: Humanities | Department: History
Topics: World History

Course Overview:
World History, Volume 1: to 1500 is designed to meet the scope and sequence of a world history course to 1500 offered at both two-year and four-year institutions. Suitable for both majors and non majors World History, Volume 1: to 1500 introduces students to a global perspective of history couched in an engaging narrative. Concepts and assessments help students think critically about the issues they encounter so they can broaden their perspective of global history. A special effort has been made to introduce and juxtapose peopleâs experiences of history for a rich and nuanced discussion. Primary source material represents the cultures being discussed from a firsthand perspective whenever possible. World History, Volume 1: to 1500 also includes the work of diverse and underrepresented scholars to ensure a full range of perspectives.

Official OpenStax Reader: https://openstax.org/books/world-history-volume-1/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_1-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'History'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('HIS 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_1-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Contemporary Mathematics',
  'MTH 101',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/contemporary-mathematics_-_WEB.pdf',
  'Contemporary Mathematics (MTH 101) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Contemporary Math

Course Overview:
Contemporary Mathematics is designed to meet the scope and sequence requirements for a liberal arts mathematics course. This resource provides stand-alone sections with a focus on showing relevance in the features as well as the examples, exercises, and exposition. Contemporary Mathematics integrates technology applications, projects, and highlights a diverse group of contributors to mathematics, statistics, and related fields.

Official OpenStax Reader: https://openstax.org/books/contemporary-mathematics/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/contemporary-mathematics_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/contemporary-mathematics_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'College Algebra 2e',
  'MTH 102',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-2e_-_WEB.pdf',
  'College Algebra 2e (MTH 102) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: College Algebra

Course Overview:
College Algebra 2e provides a comprehensive exploration of algebraic principles and meets scope and sequence requirements for a typical introductory algebra course. The modular approach and richness of content ensure that the book addresses the needs of a variety of courses. College Algebra 2e offers a wealth of examples with detailed, conceptual explanations, building a strong foundation in the material before asking students to apply what theyâve learned. The College Algebra 2e revision focused on improving relevance and representation as well as mathematical clarity and accuracy. Introductory narratives, examples, and problems were reviewed and revised using a diversity, equity, and inclusion framework. Many contexts, scenarios, and images have been changed to become even more relevant to studentsâ lives and interests. To maintain our commitment to accuracy and precision, examples, exercises, and solutions were reviewed by multiple faculty experts. All improvement suggestions and errata updates from the first edition were considered and unified across the different formats of the text. The first edition of College Algebra by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/college-algebra-2e/pages/1-introduction-to-prerequisites
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'College Algebra 2e with Corequisite Support',
  'MTH 103',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-corequisite-support-2e_-_WEB.pdf',
  'College Algebra 2e with Corequisite Support (MTH 103) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: College Algebra

Course Overview:
College Algebra 2e with Corequisite Support integrates comprehensive algebraic principles with effective foundational review. Each textbook section is paired with a thoughtfully developed, topically aligned skills module that prepares students for the course material. The modules include conceptual overviews, worked examples, and guided practice; they incorporate relevant material from OpenStaxâs Developmental Math series. To offer the most flexibility as possible, the material within College Algebra 2e with Corequisite Support will be available in several formats. The skills modules can be downloaded and/or printed for use in classes, workshops, or tutoring sessions, and will be provided as both Word and PDF files. The College Algebra 2e with Corequisite Support revision focused on improving relevance and representation as well as mathematical clarity and accuracy. Introductory narratives, examples, and problems were reviewed and revised using a diversity, equity, and inclusion framework. Many contexts, scenarios, and images have been changed to become even more relevant to studentsâ lives and interests. To maintain our commitment to accuracy and precision, examples, exercises, and solutions were reviewed by multiple faculty experts. All improvement suggestions and errata updates from the first edition were considered and unified across the different formats of the text. The first edition of College Algebra with Corequisite Support by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/college-algebra-corequisite-support-2e/pages/1-introduction-to-prerequisites
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-corequisite-support-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 103')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/college-algebra-corequisite-support-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Algebra and Trigonometry 2e',
  'MTH 104',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/algebra-and-trigonometry-2e_-_WEB.pdf',
  'Algebra and Trigonometry 2e (MTH 104) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Algebra and Trigonometry

Course Overview:
Algebra and Trigonometry 2e provides a comprehensive exploration of mathematical principles and meets scope and sequence requirements for a typical introductory algebra and trigonometry course. The modular approach and the richness of content ensure that the book addresses the needs of a variety of courses. Algebra and Trigonometry 2e offers a wealth of examples with detailed, conceptual explanations, building a strong foundation in the material before asking students to apply what theyâve learned. The Algebra and Trigonometry 2e revision focused on improving relevance and representation as well as mathematical clarity and accuracy. Introductory narratives, examples, and problems were reviewed and revised using a diversity, equity, and inclusion framework. Many contexts, scenarios, and images have been changed to become even more relevant to studentsâ lives and interests. To maintain our commitment to accuracy and precision, examples, exercises, and solutions were reviewed by multiple faculty experts. All improvement suggestions and errata updates from the first edition were considered and unified across the different formats of the text. The first edition of Algebra and Trigonometry by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/algebra-and-trigonometry-2e/pages/1-introduction-to-prerequisites
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/algebra-and-trigonometry-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 104')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/algebra-and-trigonometry-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Precalculus 2e',
  'MTH 105',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/precalculus-2e_-_WEB.pdf',
  'Precalculus 2e (MTH 105) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Precalculus

Course Overview:
Precalculus 2e provides a comprehensive exploration of mathematical principles and meets scope and sequence requirements for a typical precalculus course. The text proceeds from functions through trigonometry and ends with an introduction to calculus. The modular approach and the richness of content ensure that the book addresses the needs of a variety of courses. Precalculus 2e offers a wealth of examples with detailed, conceptual explanations, building a strong foundation in the material before asking students to apply what theyâve learned. The Precalculus 2e revision focused on improving relevance and representation as well as mathematical clarity and accuracy. Introductory narratives, examples, and problems were reviewed and revised using a diversity, equity, and inclusion framework. Many contexts, scenarios, and images have been changed to become even more relevant to studentsâ lives and interests. To maintain our commitment to accuracy and precision, examples, exercises, and solutions were reviewed by multiple faculty experts. All improvement suggestions and errata updates from the first edition were considered and unified across the different formats of the text. The first edition of Precalculus by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/precalculus-2e/pages/1-introduction-to-functions
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/precalculus-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 105')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/precalculus-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Calculus Volume 1',
  'MTH 111',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-1_-_WEB.pdf',
  'Calculus Volume 1 (MTH 111) — 100 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Calculus

Course Overview:
Calculus is designed for the typical two- or three-semester general calculus course, incorporating innovative features to enhance student learning. The book guides students through the core concepts of calculus and helps them understand how those concepts apply to their lives and the world around them. Due to the comprehensive nature of the material, we are offering the book in three volumes for flexibility and efficiency. Volume 1 covers functions, limits, derivatives, and integration. Please note that this title is published under a CC BY-NC-SA 4.0 license, which means that you are free to use and adapt, but not for commercial purposes. Changes you make need to be shared using this license.

Official OpenStax Reader: https://openstax.org/books/calculus-volume-1/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-1_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 111')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-1_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Philosophy',
  'PHL 101',
  '100 Level • Humanities',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Philosophy-WEB.pdf',
  'Introduction to Philosophy (PHL 101) — 100 Level University Course
Subject Area: Humanities | Department: Philosophy
Topics: Philosophy

Course Overview:
Designed to meet the scope and sequence of your course, Introduction to Philosophy surveys logic, metaphysics, epistemology, theories of value, and history of philosophy thematically. To provide a strong foundation in global philosophical discourse, diverse primary sources and examples are central to the design, and the text emphasizes engaged reading, critical thinking, research, and analytical skill-building through guided activities.

Official OpenStax Reader: https://openstax.org/books/introduction-philosophy/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Philosophy-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Philosophy'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PHL 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Philosophy-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'College Physics 2e',
  'PHY 101',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/college-physics-2e_-_WEB.pdf',
  'College Physics 2e (PHY 101) — 100 Level University Course
Subject Area: Science | Department: Physics
Topics: Physics

Course Overview:
College Physics 2e introduces topics conceptually and progresses through clear explanations in the context of career-oriented, practical applications, and meets the scope and sequence of an algebra-based physics course. The narrative of physics and scientific discovery has been even further expanded to focus on including more diverse contributors to the field. Building on the success of the first edition the authors have increased focus on interdisciplinary connections, including enhancements to biological and medical applications. The problem solving approach has been revised to further unify conceptual, analytical, and calculation skills within the learning process, the authors have integrated a wide array of strategies and supports throughout the text for students. The first edition of College Physics by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/college-physics-2e/pages/1-introduction-to-science-and-the-realm-of-physics-physical-quantities-and-units
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/college-physics-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Physics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PHY 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/college-physics-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'University Physics Volume 1',
  'PHY 102',
  '100 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-1_-_WEB.pdf',
  'University Physics Volume 1 (PHY 102) — 100 Level University Course
Subject Area: Science | Department: Physics
Topics: Physics

Course Overview:
University Physics is a three-volume collection that meets the scope and sequence requirements for two- and three-semester calculus-based physics courses. Volume 1 covers mechanics, sound, oscillations, and waves. Volume 2 covers thermodynamics, electricity and magnetism, and Volume 3 covers optics and modern physics. This textbook emphasizes connections between theory and application, making physics concepts interesting and accessible to students while maintaining the mathematical rigor inherent in the subject. Frequent, strong examples focus on how to approach a problem, how to work with the equations, and how to check and generalize the result.

Official OpenStax Reader: https://openstax.org/books/university-physics-volume-1/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-1_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Physics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PHY 102')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-1_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Political Science',
  'POL 101',
  '100 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Political_Science_-_WEB.pdf',
  'Introduction to Political Science (POL 101) — 100 Level University Course
Subject Area: Social Sciences | Department: Political Science
Topics: Political Science

Course Overview:
Designed to meet the scope and sequence of your course, OpenStax Introduction to Political Science provides a strong foundation in global political systems, exploring how and why political realities unfold. Rich with examples of individual and national social action, this text emphasizes studentsâ role in the political sphere and equips them to be active and informed participants in civil society. Learn more about what this free, openly-licensed textbook has to offer you and your students. If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/introduction-political-science/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Political_Science_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Political Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('POL 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction_to_Political_Science_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Psychology 2e',
  'PSY 101',
  '100 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Psychology2e_WEB.pdf',
  'Psychology 2e (PSY 101) — 100 Level University Course
Subject Area: Social Sciences | Department: Psychology
Topics: Psychology

Course Overview:
Psychology 2e is designed to meet scope and sequence requirements for the single-semester introduction to psychology course. The book offers a comprehensive treatment of core concepts, grounded in both classic studies and current and emerging research. The text also includes coverage of the DSM-5 in examinations of psychological disorders. Psychology incorporates discussions that reflect the diversity within the discipline, as well as the diversity of cultures and communities across the globe. The second edition contains detailed updates to address comments and suggestions from users. Significant improvements and additions were made in the areas of research currency, diversity and representation, and the relevance and recency of the examples. Many concepts were expanded or clarified, particularly through the judicious addition of detail and further explanation where necessary. Finally, the authors addressed the replication issues in the psychology discipline, both in the research chapter and where appropriate throughout the book. Changes made in Psychology 2e are described in the preface to help instructors transition to the second edition. The first edition of Psychology by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/psychology-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Psychology2e_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Psychology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PSY 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Psychology2e_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Sociology 3e',
  'SOC 101',
  '100 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/introduction-sociology-3e_-_WEB.pdf',
  'Introduction to Sociology 3e (SOC 101) — 100 Level University Course
Subject Area: Social Sciences | Department: Sociology
Topics: Sociology

Course Overview:
Introduction to Sociology 3e aligns to the topics and objectives of many introductory sociology courses. It is arranged in a manner that provides foundational sociological theories and contexts, then progresses through various aspects of human and societal interactions. The new edition is focused on driving meaningful and memorable learning experiences related to critical thinking about society and culture. The text includes comprehensive coverage of core concepts, discussions and data relevant to a diverse audience, and features that draw learners into the discipline in powerful and personal ways. Overall, Introduction to Sociology 3e aims to center the course and discipline as crucial elements for understanding relationships, society, and civic engagement; the authors seek to lay the foundation for students to apply what they learn throughout their lives and careers. The authors, reviewers, and the entire team worked to build understanding of the causes and impacts of discrimination and prejudice. Introduction to Sociology 3e contains dozens of examples of discrimination and its outcomes regarding social science, society, institutions, and individuals. The text seeks to strike a balance between confronting the damaging aspects of our culture and history and celebrating those who have driven change and overcome challenges. The core discussion of these topics are present in Chapter 11 on Race and Ethnicity, and Chapter 12 on Gender, Sex, and Sexuality, but their causes and effects are extensively discussed in the context of other topics, including education, law enforcement, government, healthcare, the economy, and so on. Together and when connected by an instructor, these elements have potential for deep and lasting effects. Changes made in Introduction to Sociology 3e are described in the preface to help instructors transition to the third edition. The second edition of Introduction to Sociology by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/introduction-sociology-3e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/introduction-sociology-3e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Sociology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('SOC 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/introduction-sociology-3e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introductory Statistics 2e',
  'STA 101',
  '100 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/introductory-statistics-2e_-_WEB.pdf',
  'Introductory Statistics 2e (STA 101) — 100 Level University Course
Subject Area: Math | Department: Statistics & Mathematics
Topics: Statistics

Course Overview:
Introductory Statistics 2e provides an engaging, practical, and thorough overview of the core concepts and skills taught in most one-semester statistics courses. The text focuses on diverse applications from a variety of fields and societal contexts, including business, healthcare, sciences, sociology, political science, computing, and several others. The material supports students with conceptual narratives, detailed step-by-step examples, and a wealth of illustrations, as well as collaborative exercises, technology integration problems, and statistics labs. The text assumes some knowledge of intermediate algebra, and includes thousands of problems and exercises that offer instructors and students ample opportunity to explore and reinforce useful statistical skills. The first edition of Introductory Statistics by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/introductory-statistics-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/introductory-statistics-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Statistics & Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('STA 101')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/introductory-statistics-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Accounting, Volume 2: Managerial Accounting',
  'ACC 201',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-managerial-accounting_-_WEB.pdf',
  'Principles of Accounting, Volume 2: Managerial Accounting (ACC 201) — 200 Level University Course
Subject Area: Business | Department: Accounting
Topics: Accounting and Finance

Course Overview:
Principles of Accounting is designed to meet the scope and sequence requirements of a two-semester accounting course that covers the fundamentals of financial and managerial accounting. Due to the comprehensive nature of the material, we are offering the book in two volumes. This book is specifically designed to appeal to both accounting and non-accounting majors, exposing students to the core concepts of accounting in familiar ways to build a strong foundation that can be applied across business fields. Each chapter opens with a relatable real-life scenario for todayâs college student. Thoughtfully designed examples are presented throughout each chapter, allowing students to build on emerging accounting knowledge. Concepts are further reinforced through applicable connections to more detailed business processes. Students are immersed in the âwhyâ as well as the âhowâ aspects of accounting in order to reinforce concepts and promote comprehension over rote memorization.

Official OpenStax Reader: https://openstax.org/books/principles-managerial-accounting/pages/1-why-it-matters
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-managerial-accounting_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Accounting'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ACC 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-managerial-accounting_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Anatomy and Physiology 2e',
  'ANA 201',
  '200 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/anatomy-and-physiology-2e_-_WEB.pdf',
  'Anatomy and Physiology 2e (ANA 201) — 200 Level University Course
Subject Area: Science | Department: Anatomy & Physiology
Topics: Anatomy and Physiology

Course Overview:
Anatomy and Physiology 2e is developed to meet the scope and sequence for a two-semester human anatomy and physiology course for life science and allied health majors. The book is organized by body systems. The revision focuses on inclusive and equitable instruction and includes new student support. Illustrations have been extensively revised to be clearer and more inclusive. The web-based version of Anatomy and Physiology 2e also features links to surgical videos, histology, and interactive diagrams. Please learn more about the changes by previewing the preface. The first edition of Anatomy and Physiology by OpenStax is available in web view here . If you have encountered a white screen while accessing your OpenStax textbook, our developers suggest closing all of your OpenStax.org tabs and then loading the book again.

Official OpenStax Reader: https://openstax.org/books/anatomy-and-physiology-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/anatomy-and-physiology-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Anatomy & Physiology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ANA 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/anatomy-and-physiology-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Management',
  'BUS 201',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-management_-_WEB.pdf',
  'Principles of Management (BUS 201) — 200 Level University Course
Subject Area: Business | Department: Business Administration
Topics: Management and Marketing

Course Overview:
Principles of Management is designed to meet the scope and sequence requirements of the introductory course on management. This is a traditional approach to management using the leading, planning, organizing, and controlling approach. Management is a broad business discipline, and the Principles of Management course covers many management areas such as human resource management and strategic management, as well as behavioral areas such as motivation. No one individual can be an expert in all areas of management, so an additional benefit of this text is that specialists in a variety of areas have authored individual chapters.

Official OpenStax Reader: https://openstax.org/books/principles-management/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-management_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Business Administration'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BUS 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-management_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Organizational Behavior',
  'BUS 202',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/organizational-behavior_-_WEB.pdf',
  'Organizational Behavior (BUS 202) — 200 Level University Course
Subject Area: Business | Department: Organizational Behavior
Topics: Management and Marketing

Course Overview:
This OpenStax resource aligns to introductory courses in Organizational Behavior. The text presents the theory, concepts, and applications with particular emphasis on the impact that individuals and groups can have on organizational performance and culture. An array of recurring features engages students in entrepreneurial thinking, managing change, using tools/technology, and responsible management.

Official OpenStax Reader: https://openstax.org/books/organizational-behavior/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/organizational-behavior_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Organizational Behavior'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BUS 202')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/organizational-behavior_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Foundations of Information Systems',
  'CSC 201',
  '200 Level • Computer Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Foundations_of_Information_Systems_-_WEB_oNlbGYl.pdf',
  'Foundations of Information Systems (CSC 201) — 200 Level University Course
Subject Area: Computer Science | Department: Computer Science & IT
Topics: Information Systems

Course Overview:
Foundations of Information Systems aligns to the topics and objectives of most introductory information systems courses in computer science and information technology, as well as in other subject areas such as health and business information systems. The offering helps students understand foundational concepts including hardware, software, database management systems, and data networks. The instruction is based on the ACM/IEEE/AIS curriculum standards for information systems (IS2020) that allow institutions to use the content for the purposes of accreditation for ABET, AACSB, and ACBSP. The material focuses on developing and applying knowledge regarding the collection, processing, storage, distribution, and value of information. Students will also learn about the various interactions between information systems professionals and others in organizations, so that they understand how to collaborate with management, colleagues, customers, and suppliers. Foundations of Information Systems is designed to engage students through a combination of practical, real-world applications and thought-provoking scenarios that promote critical thinking and a deeper understanding of core concepts. The pedagogical approach is centered on making information systems relevant to students from an array of backgrounds and career interests. By connecting theory to practice and encouraging students to explore real-world issues, Foundations of Information Systems equips students with the knowledge and skills necessary for success in their academic and professional journeys.

Official OpenStax Reader: https://openstax.org/books/foundations-information-systems/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Foundations_of_Information_Systems_-_WEB_oNlbGYl.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Computer Science & IT'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CSC 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Foundations_of_Information_Systems_-_WEB_oNlbGYl.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Workplace Software and Skills',
  'CSC 202',
  '200 Level • Computer Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Workplace_Software_and_Skills_-_WEB_IlfJtcP.pdf',
  'Workplace Software and Skills (CSC 202) — 200 Level University Course
Subject Area: Computer Science | Department: Information Technology
Topics: Business Technologies, Business Technologies

Course Overview:
Workplace Software and Skills is designed to flexibly support a range of courses covering computer literacy, Microsoft Office, and Google Suite applications. The textbook covers both hard and soft skills that are applicable to a broad range of academic majors and careers. Chapters combine studio learning and guided practice with scaffolded activities designed to reinforce a studentâs ability to perform higher-order tasks independently. Workplace Software and Skills leverages complementary product features in spreadsheet, word processing, presentation, and similar applications. Modules are designed for maximum flexibility by including both Microsoft Office Suite and Google Suite applications, in order to best reflect the skills needed for todayâs workforce. Authentic activities and real-world contexts develop a cumulative and thorough understanding, which reinforces the importance of cross-platform proficiency. Highly visible features also note Apple/Mac functions as needed.

Official OpenStax Reader: https://openstax.org/books/workplace-software-skills/pages/1-chapter-scenario
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Workplace_Software_and_Skills_-_WEB_IlfJtcP.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Information Technology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CSC 202')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Workplace_Software_and_Skills_-_WEB_IlfJtcP.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Macroeconomics 3e',
  'ECN 201',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-macroeconomics-3e_-_WEB.pdf',
  'Principles of Macroeconomics 3e (ECN 201) — 200 Level University Course
Subject Area: Business | Department: Economics
Topics: Economics, Economics

Course Overview:
Principles of Macroeconomics 3e covers the scope and sequence of most one semester introductory macroeconomics courses. The third edition takes a balanced approach to the theory and application of macroeconomics concepts. The text uses conversational language and ample illustrations to explore economic theories, and provides a wide array of examples using both fictional and real-world scenarios. The third edition has been carefully and thoroughly updated to reflect current data and understanding, as well as to provide a deeper background in diverse contributors and their impacts on economic thought and analysis. For example, the third edition highlights the research and views of a broader group of economists. Brief references and deeply explored socio-political examples have also been updated to showcase the critical â and sometimes unnoticed â ties between economic developments and topics relevant to students. A fuller list of changes made in Principles of Macroeconomics 3e are described in the preface and the transition guide to help instructors transition to the third edition. The second edition of Principles of Macroeconomics by OpenStax is available in web view here . OpenStax is retiring Principles of Microeconomics and Principles of Macroeconomics for AP 2e textbooks because they are outdated. We recommend that Advanced Placement instructors and students use the college-level textbooks.

Official OpenStax Reader: https://openstax.org/books/principles-macroeconomics-3e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-macroeconomics-3e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Economics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ECN 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-macroeconomics-3e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Entrepreneurship',
  'ENT 201',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Entrepreneurship-WEB.pdf',
  'Entrepreneurship (ENT 201) — 200 Level University Course
Subject Area: Business | Department: Entrepreneurship
Topics: Management and Marketing

Course Overview:
This textbook is intended for use in introductory Entrepreneurship classes at the undergraduate level. Due to the wide range of audiences and course approaches, the book is designed to be as flexible as possible. Theoretical and practical aspects are presented in a balanced manner, and specific components such as the business plan are provided in multiple formats. Entrepreneurship aims to drive students toward active participation in entrepreneurial roles, and exposes them to a wide range of companies and scenarios.

Official OpenStax Reader: https://openstax.org/books/entrepreneurship/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Entrepreneurship-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Entrepreneurship'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ENT 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Entrepreneurship-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'World History, Volume 2: from 1400',
  'HIS 201',
  '200 Level • Humanities',
  'https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_2-WEB.pdf',
  'World History, Volume 2: from 1400 (HIS 201) — 200 Level University Course
Subject Area: Humanities | Department: History
Topics: World History

Course Overview:
World History, Volume 2: from 1400 is designed to meet the scope and sequence of a world history course from 1400 offered at both two-year and four-year institutions. Suitable for both majors and non majors World History, Volume 2: from 1400 introduces students to a global perspective of history couched in an engaging narrative. Concepts and assessments help students think critically about the issues they encounter so they can broaden their perspective of global history. A special effort has been made to introduce and juxtapose peopleâs experiences of history for a rich and nuanced discussion. Primary source material represents the cultures being discussed from a firsthand perspective whenever possible. World History, Volume 2: from 1400 also includes the work of diverse and underrepresented scholars to ensure a full range of perspectives.

Official OpenStax Reader: https://openstax.org/books/world-history-volume-2/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_2-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'History'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('HIS 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/World_History_Volume_2-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'U.S. History',
  'HIS 202',
  '200 Level • Humanities',
  'https://assets.openstax.org/oscms-prodcms/media/documents/US_History_-_WEB.pdf',
  'U.S. History (HIS 202) — 200 Level University Course
Subject Area: Humanities | Department: History
Topics: U.S. History

Course Overview:
U.S. History is designed to meet the scope and sequence requirements of most introductory courses. The text provides a balanced approach to U.S. history, considering the people, events, and ideas that have shaped the United States from both the top down (politics, economics, diplomacy) and bottom up (eyewitness accounts, lived experience). U.S. History covers key forces that form the American experience, with particular attention to issues of race, class, and gender.

Official OpenStax Reader: https://openstax.org/books/us-history/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/US_History_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'History'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('HIS 202')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/US_History_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Microbiology',
  'MCB 201',
  '200 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/microbiology_-_WEB.pdf',
  'Microbiology (MCB 201) — 200 Level University Course
Subject Area: Science | Department: Microbiology
Topics: Biology

Course Overview:
Microbiology covers the scope and sequence requirements for a single-semester microbiology course for non-majors. The book presents the core concepts of microbiology with a focus on applications for careers in allied health. The pedagogical features of the text make the material interesting and accessible while maintaining the career-application focus and scientific rigor inherent in the subject matter. Microbiology âs art program enhances studentsâ understanding of concepts through clear and effective illustrations, diagrams, and photographs. Microbiology is produced through a collaborative publishing agreement between OpenStax and the American Society for Microbiology Press. The book aligns with the curriculum guidelines of the American Society for Microbiology.

Official OpenStax Reader: https://openstax.org/books/microbiology/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/microbiology_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Microbiology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MCB 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/microbiology_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Marketing',
  'MKT 201',
  '200 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/principles-marketing_-_WEB.pdf',
  'Principles of Marketing (MKT 201) — 200 Level University Course
Subject Area: Business | Department: Marketing
Topics: Management and Marketing

Course Overview:
Principles of Marketing is designed to meet the scope and sequence for a one-semester marketing course for undergraduate business majors and minors. Principles of Marketing provides a solid grounding in the core concepts and frameworks of marketing theory and analysis so that business students interested in a major or minor in marketing will also be prepared for more rigorous, upper-level elective courses. Concepts are further reinforced through detailed, diverse, and realistic company and organization scenarios and examples from various industries and geographical locations. To illuminate the meaningful applications and implications of marketing ideas, the book incorporates a modern approach providing connections between topics, solutions, and real-world problems. Principles of Marketing is modular, allowing flexibility for courses with varied learning outcomes and coverage.

Official OpenStax Reader: https://openstax.org/books/principles-marketing/pages/1-unit-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/principles-marketing_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Marketing'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MKT 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/principles-marketing_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Calculus Volume 2',
  'MTH 201',
  '200 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-2_-_WEB.pdf',
  'Calculus Volume 2 (MTH 201) — 200 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Calculus

Course Overview:
Calculus is designed for the typical two- or three-semester general calculus course, incorporating innovative features to enhance student learning. The book guides students through the core concepts of calculus and helps them understand how those concepts apply to their lives and the world around them. Due to the comprehensive nature of the material, we are offering the book in three volumes for flexibility and efficiency. Volume 2 covers integration, differential equations, sequences and series, and parametric equations and polar coordinates. Please note that this title is published under a CC BY-NC-SA 4.0 license, which means that you are free to use and adapt, but not for commercial purposes. Changes you make need to be shared using this license.

Official OpenStax Reader: https://openstax.org/books/calculus-volume-2/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-2_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-2_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Fundamentals of Nursing',
  'NSC 201',
  '200 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Fundamentals_of_Nursing_-_WEB.pdf',
  'Fundamentals of Nursing (NSC 201) — 200 Level University Course
Subject Area: Nursing | Department: Nursing Science
Topics: Fundamentals and Skills

Course Overview:
Fundamentals of Nursing aligns with the outcomes and competencies of a nursing fundamentals course. It is designed to provide students with the foundational knowledge and practical expertise essential for delivering holistic and patient-centered care. The authors emphasize the application of clinical judgment across diverse healthcare environments, ensuring readiness to deliver high-quality, compassionate care in an inclusive and supportive manner. Composed of 43 chapters, Fundamentals of Nursing offers an in-depth exploration of the roles and responsibilities of the nursing profession, the healthcare environment, and the application of critical thinking and evidence-based practice. Fundamentals of Nursing features a variety of engaging and informative resources designed to prepare students for real-world clinical environments. By simulating patient interactions, students develop critical communication skills essential for effective nursing care. Insights from practicing nurses provide real-world perspectives, helping bridge the gap between theory and practice. The offering builds student confidence and competence through its focus on Quality and Safety Education for Nurses (QSEN), inclusion of robust unfolding case studies, and integration of NCLEX practice.

Official OpenStax Reader: https://openstax.org/books/fundamentals-nursing/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Fundamentals_of_Nursing_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Fundamentals_of_Nursing_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Nutrition for Nurses',
  'NSC 202',
  '200 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Nutrition_for_Nurses-WEB.pdf',
  'Nutrition for Nurses (NSC 202) — 200 Level University Course
Subject Area: Nursing | Department: Nursing Science
Topics: Nutrition and Pharmacology

Course Overview:
Nutrition for Nurses is structured to support the flexible integration of nutrition content across both system-based and nursing competency-based curricula. It can be used whether nutrition is taught as a standalone course or part of another nursing course. The table of contents for Nutrition for Nurses presents content in 20 chapters, organized into 9 thematic units. The text emphasizes evidence-based practice and holistic assessment to facilitate the integration of nutritional awareness for pre-licensure nursing students in the provision of client-centered care. Nutrition for Nurses helps students develop sound clinical judgment as well as a deep understanding of the impact of nutrition on body systems across the lifespan. Written and reviewed by highly experienced faculty, Nutrition for Nurses includes a detailed narrative, extensive features and learning resources, and ample student support. The presentation utilizes concepts promoting the development of clinical judgment by building upon the systematic model developed by the National Council of State Boards of Nursing (NCSBN).

Official OpenStax Reader: https://openstax.org/books/nutrition/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Nutrition_for_Nurses-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 202')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Nutrition_for_Nurses-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Clinical Nursing Skills',
  'NSC 203',
  '200 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Clinical-Nursing-Skills-WEB.pdf',
  'Clinical Nursing Skills (NSC 203) — 200 Level University Course
Subject Area: Nursing | Department: Nursing Science
Topics: Fundamentals and Skills

Course Overview:
Clinical Nursing Skills is designed to equip nursing students with the practical knowledge and hands-on skills necessary to provide comprehensive patient care. The material emphasizes the application of clinical judgment in a variety of settings, ensuring that students are prepared to deliver high-quality care across different patient populations and clinical scenarios. The content utilizes concepts promoting the development of clinical judgment by building upon the systematic model developed by the National Council of State Boards of Nursing (NCSBN). Clinical Nursing Skills provides detailed instructions on basic procedures such as hygiene, mobility, vital signs assessment, medication administration, and wound care. It also guides students through more complex skills, including intravenous therapy, catheterization, tracheostomy care, and emergency interventions. By integrating the Clinical Judgment Measurement Model, the material helps students recognize, analyze, prioritize, create, act, and evaluate outcomes in various clinical situations, fostering critical thinking and clinical decision making. By studying Clinical Nursing Skills , students will gain the confidence and competence needed to perform essential nursing tasks, make informed clinical decisions, and provide compassionate, patient-centered care, which will prepare students for success in their clinical rotations and future professional practice.

Official OpenStax Reader: https://openstax.org/books/clinical-nursing-skills/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Clinical-Nursing-Skills-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 203')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Clinical-Nursing-Skills-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'University Physics Volume 2',
  'PHY 201',
  '200 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-2_-_WEB.pdf',
  'University Physics Volume 2 (PHY 201) — 200 Level University Course
Subject Area: Science | Department: Physics
Topics: Physics

Course Overview:
University Physics is a three-volume collection that meets the scope and sequence requirements for two- and three-semester calculus-based physics courses. Volume 1 covers mechanics, sound, oscillations, and waves. Volume 2 covers thermodynamics, electricity and magnetism, and Volume 3 covers optics and modern physics. This textbook emphasizes connections between theory and application, making physics concepts interesting and accessible to students while maintaining the mathematical rigor inherent in the subject. Frequent, strong examples focus on how to approach a problem, how to work with the equations, and how to check and generalize the result.

Official OpenStax Reader: https://openstax.org/books/university-physics-volume-2/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-2_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Physics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PHY 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-2_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'American Government 4e',
  'POL 201',
  '200 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/American_Government_4e_-_WEB_eM2Tuqh.pdf',
  'American Government 4e (POL 201) — 200 Level University Course
Subject Area: Social Sciences | Department: Political Science
Topics: American Government

Course Overview:
American Government 4e aligns with the topics and objectives of many government courses. The authors have worked to develop meaningful and memorable explanations, narratives, and examples regarding the actions, workings, and outputs of government. The offering focuses on the real-world impact of government, and presents the importance and benefits of civic engagement by students. This book follows a logical progression from the fundamental principles of institutional design at the founding, to avenues of political participation, to thorough coverage of political structures. American Government 4e is designed to continually build upon what students have already learned and emphasizes connections between topics as well as between theory and applications. The goal of each section is to enable students not just to recognize concepts, but to work with them in ways that will be useful in later courses, future careers, and as engaged citizens. In order to help students understand the ways that government, society, and individuals interconnect, the revision includes updated information on the 2024 election results, recent court decisions and legal actions, and new opportunities for civic engagement. Changes made in American Government 4e are described in the preface to help instructors transition to the fourth edition. The third edition of American Government by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/american-government-4e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/American_Government_4e_-_WEB_eM2Tuqh.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Political Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('POL 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/American_Government_4e_-_WEB_eM2Tuqh.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Lifespan Development',
  'PSY 201',
  '200 Level • Social Sciences',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Lifespan_Development_-_WEB.pdf',
  'Lifespan Development (PSY 201) — 200 Level University Course
Subject Area: Social Sciences | Department: Psychology & Development
Topics: Lifespan Development

Course Overview:
Lifespan Development aligns to the topics and objectives of most introductory developmental psychology courses taught across departments. Grounded in foundational theories and scientific research, the text teaches students about core aspects of human developmentâphysical, cognitive, social, emotionalâacross the lifespan. A primary goal of the book is to incorporate content, scholarship, and activities that explore a variety of perspectives that encourage all students to feel seen and included. Lifespan Development strives to openly address complex topics with scholarly responsibility and an effort to increase equity and inclusion in the research presented, as well as to foster student engagement in the classroom through relevant examples and applications. Focused on driving meaningful and memorable learning experiences, the narrative places concepts in contexts that give students the means to understand human development and how that knowledge can be applied to and improve their own lives and the lives of others.

Official OpenStax Reader: https://openstax.org/books/lifespan-development/pages/1-what-does-psychology-say
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Lifespan_Development_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Psychology & Development'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PSY 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Lifespan_Development_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introductory Business Statistics 2e',
  'STA 201',
  '200 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/introductory-business-statistics-2e_-_WEB.pdf',
  'Introductory Business Statistics 2e (STA 201) — 200 Level University Course
Subject Area: Math | Department: Business Statistics
Topics: Statistics, Business Statistics

Course Overview:
Introductory Business Statistics 2e aligns with the topics and objectives of the typical one-semester statistics course for business, economics, and related majors. The text provides detailed and supportive explanations and extensive step-by-step walkthroughs. The author places a significant emphasis on the development and practical application of formulas so that students have a deeper understanding of their interpretation and application of data. Problems and exercises are largely centered on business topics, though other applications are provided in order to increase relevance and showcase the critical role of statistics in a number of fields and real-world contexts. The second edition retains the organization of the original text. Based on extensive feedback from adopters and students, the revision focused on improving currency and relevance, particularly in examples and problems. A detailed transition guide is available for instructors. The first edition of Introductory Business Statistics by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/introductory-business-statistics-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/introductory-business-statistics-2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Business Statistics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('STA 201')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/introductory-business-statistics-2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Business Ethics',
  'BUS 301',
  '300 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/business-ethics_-_WEB.pdf',
  'Business Ethics (BUS 301) — 300 Level University Course
Subject Area: Business | Department: Business Ethics
Topics: Business Law and Ethics

Course Overview:
Business Ethics is designed to meet the scope and sequence requirements of the single-semester business ethics course. This title includes innovative features designed to enhance student learning, including case studies, application scenarios, and links to video interviews with executives, all of which help instill in students a sense of ethical awareness and responsibility.

Official OpenStax Reader: https://openstax.org/books/business-ethics/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/business-ethics_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Business Ethics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('BUS 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/business-ethics_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Organic Chemistry: A Tenth Edition',
  'CHM 301',
  '300 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/organic-chemistry_-_WEB.pdf',
  'Organic Chemistry: A Tenth Edition (CHM 301) — 300 Level University Course
Subject Area: Science | Department: Chemistry
Topics: Chemistry

Course Overview:
John McMurry''s Organic Chemistry is renowned as the most clearly written book available for organic chemistry. In John McMurry''s words, "I wrote this book because I love writing. I get great pleasure and satisfaction from taking a complicated subject, turning it around until I see it clearly from a new angle, and then explaining it in simple words." In Organic Chemistry: A Tenth Edition from OpenStax, McMurry continues this tradition while updating scientific discoveries, highlighting new applications, scrutinizing every piece of art, and providing example problems to assist students. Organic Chemistry: A Tenth Edition continues to meet the scope and sequence of a two-semester organic chemistry course that follows a functional group approach. A highlighted list of changes along with a detailed table of contents and ancillary descriptions can be found on the Instructor and Student resources sections of this page. John McMurry decided to publish Organic Chemistry: A Tenth Edition under an open license as a tribute to his son, Peter McMurry, who passed away from cystic fibrosis in December 2019. Please click here to learn more about Peter''s legacy and to support the fight against cystic fibrosis.

Official OpenStax Reader: https://openstax.org/books/organic-chemistry/pages/dedication-and-preface
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/organic-chemistry_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Chemistry'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CHM 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/organic-chemistry_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Data Science',
  'CSC 301',
  '300 Level • Computer Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Principles-of-Data-Science-WEB.pdf',
  'Principles of Data Science (CSC 301) — 300 Level University Course
Subject Area: Computer Science | Department: Data Science & Computing
Topics: Principles of Data Science, Business Statistics, Principles of Data Science

Course Overview:
Principles of Data Science is intended to support one- or two-semester courses in data science. It is appropriate for data science majors and minors as well as students concentrating in business, finance, health care, engineering, the sciences, and a number of other fields where data science has become critically important. The authors have included a diverse mix of scenarios, examples, and data types for analysis and discussion purposes. These include both fictional contexts and real-world sources, such as the Federal Reserve Economic Database and Nasdaq. Data sets focus on a range of topics: business, science, social sciences. Applications include healthcare, physical sciences, demographics, policy, and finance. Data ethics and the emergence of artificial intelligence are covered deeply â both in their own chapters and as consistent threads throughout the course material. The authors and contributors have developed rich in-chapter example problems and extensive practice exercises that encourage students to apply concepts in a variety of situations. Technical illustrations and Python code support and supplement the principles and theory. The text also includes direct links to downloadable data sets and Python code, as well as guidance on how to use them.

Official OpenStax Reader: https://openstax.org/books/principles-data-science/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Principles-of-Data-Science-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Data Science & Computing'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('CSC 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Principles-of-Data-Science-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Principles of Finance 2e',
  'FIN 301',
  '300 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Principles_of_Finance_2e_-_WEB_.pdf',
  'Principles of Finance 2e (FIN 301) — 300 Level University Course
Subject Area: Business | Department: Banking & Finance
Topics: Accounting and Finance

Course Overview:
Designed to meet the scope and sequence of your course, Principles of Finance 2e provides a strong foundation in financial applications using an innovative use-case approach to explore their role in business decision-making. An array of financial calculator and downloadable Microsoft Excel data exercises also engage students in experiential learning throughout. With flexible integration of technical instruction and data, this title prepares students for current practice and continual evolution. The first edition of Principles of Finance by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/principles-finance-2e/pages/1-why-it-matters
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Principles_of_Finance_2e_-_WEB_.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Banking & Finance'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('FIN 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Principles_of_Finance_2e_-_WEB_.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Business Law I Essentials 2e',
  'LAW 301',
  '300 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Business_Law_I_Essentials_2e_-_WEB.pdf',
  'Business Law I Essentials 2e (LAW 301) — 300 Level University Course
Subject Area: Business | Department: Business Law
Topics: Business Law and Ethics

Course Overview:
Business Law I Essentials 2e is a brief introductory textbook designed to meet the scope and sequence requirements of courses on Business Law or the Legal Environment of Business. The concepts are presented in a streamlined manner, and cover the key concepts necessary to establish a strong foundation in the subject. The textbook follows a traditional approach to the study of business law. Each chapter contains learning objectives, explanatory narrative and concepts, references for further reading, and end-of-chapter questions. Business Law I Essentials 2e may need to be supplemented with additional content, cases, or related materials, and is offered as a foundational resource that focuses on the baseline concepts, issues, and approaches. The first edition of Business Law I Essentials by OpenStax is available in web view here .

Official OpenStax Reader: https://openstax.org/books/business-law-i-essentials-2e/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Business_Law_I_Essentials_2e_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Business Law'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('LAW 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Business_Law_I_Essentials_2e_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Calculus Volume 3',
  'MTH 301',
  '300 Level • Math',
  'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-3_-_WEB.pdf',
  'Calculus Volume 3 (MTH 301) — 300 Level University Course
Subject Area: Math | Department: Mathematics
Topics: Calculus

Course Overview:
Calculus is designed for the typical two- or three-semester general calculus course, incorporating innovative features to enhance student learning. The book guides students through the core concepts of calculus and helps them understand how those concepts apply to their lives and the world around them. Due to the comprehensive nature of the material, we are offering the book in three volumes for flexibility and efficiency. Volume 3 covers parametric equations and polar coordinates, vectors, functions of several variables, multiple integration, and second-order differential equations. Please note that this title is published under a CC BY-NC-SA 4.0 license, which means that you are free to use and adapt, but not for commercial purposes. Changes you make need to be shared using this license.

Official OpenStax Reader: https://openstax.org/books/calculus-volume-3/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-3_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Mathematics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MTH 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/calculus-volume-3_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Behavioral Neuroscience',
  'NEU 301',
  '300 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction-Behavioral-Neuroscience_-_WEB.pdf',
  'Introduction to Behavioral Neuroscience (NEU 301) — 300 Level University Course
Subject Area: Science | Department: Neuroscience & Biology
Topics: Biology, Psychology

Course Overview:
Introduction to Behavioral Neuroscience aligns to the topics and objectives of introductory behavioral neuroscience courses taught in psychology, biology, neuroscience, and similar departments. This offering is intended for undergraduates with no presumed college-level science coursework, and presents the foundational principles of brain-behavior-environment interactions. In Introduction to Behavioral Neuroscience , students will begin to understand how the physiology of the nervous system and the environment dictate our movements, thoughts and feelings. Students will be challenged to think about real neuroscience experiments, appreciate how neuroscience knowledge evolves over time, and consider open questions in the field. They will also be invited to learn about the people behind the science, such as through interview videos and researcher profiles. The development of this material was supported by the U.S. National Science Foundation under IOS-2035041 to Elizabeth Kirby. The opinions, descriptions, recommendations, and findings are those of the contributors, and do not necessarily reflect the views of NSF. An Affordable Learning Exchange grant to Elizabeth Kirby from the Ohio State University also supported development of this material.

Official OpenStax Reader: https://openstax.org/books/introduction-behavioral-neuroscience/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Introduction-Behavioral-Neuroscience_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Neuroscience & Biology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NEU 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Introduction-Behavioral-Neuroscience_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Pharmacology for Nurses',
  'NSC 301',
  '300 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Pharmacology-WEB.pdf',
  'Pharmacology for Nurses (NSC 301) — 300 Level University Course
Subject Area: Nursing | Department: Nursing & Pharmacology
Topics: Nutrition and Pharmacology

Course Overview:
Pharmacology for Nurses is intended for nursing students in an introductory program. It provides a fundamental understanding of the therapeutic use of drugs, so the nurse can provide safe and effective care to the client. Along with a discussion of each body system, the text also reviews the pathophysiology of various disease processes and medications used in treatment. The table of contents presents 40 chapter topics, organized into 11 units. The first unit, consisting of 3 chapters, provides a broad overview of pharmacology, with the following 10 units focused on specific body systems. Pharmacology for Nurses helps students prepare for the licensing exam and their careers by offering applicable, real-life content in short, manageable sections. The material focuses on common client conditions that nurses will encounter throughout their career and embraces a skills orientation (what does a nurse do ). The text presents information in a holistic manner that ties the disease process to its pharmacological treatment. As a result, Pharmacology for Nurses will give students the confidence to safely administer medications to clients, as well as provide medication education to clients and their caregivers.

Official OpenStax Reader: https://openstax.org/books/pharmacology/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Pharmacology-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing & Pharmacology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Pharmacology-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Maternal-Newborn Nursing',
  'NSC 302',
  '300 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Maternal-Newborn_Nursing-WEB.pdf',
  'Maternal-Newborn Nursing (NSC 302) — 300 Level University Course
Subject Area: Nursing | Department: Nursing Science
Topics: Maternal-Newborn Nursing

Course Overview:
Maternal-Newborn Nursing introduces students to the concepts and skills related to pregnancy, birth, postpartum, newborn care, reproductive health, and social determinants related to those topics. Written and thoroughly reviewed by experienced nurse educators, the material focuses on patient safety, mental health, and inclusive care, and offers robust real-world scenarios and situational patient education experiences to apply concepts to practice. Maternal-Newborn Nursing builds on the studentsâ existing knowledge and skills and expands their learning to new concepts and considerations. Students will be able to implement the Clinical Judgement Measurement Model to recognize, analyze, prioritize, create, act on, and evaluate outcomes throughout the many conditions presented across the life stages. The offering integrates core frameworks such as QSEN, and its robust sets of practice questions, unfolding case studies, and additional resources support the Next Generation NCLEX.

Official OpenStax Reader: https://openstax.org/books/maternal-newborn-nursing/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Maternal-Newborn_Nursing-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 302')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Maternal-Newborn_Nursing-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Population Health for Nurses',
  'NSC 303',
  '300 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Population_Health_for_Nurses_-_WEB.pdf',
  'Population Health for Nurses (NSC 303) — 300 Level University Course
Subject Area: Nursing | Department: Community Health & Nursing
Topics: Population and Community Health

Course Overview:
Population Health for Nurses prepares nurses to develop interventions, policies, and practices that promote health equity and improved health outcomes across the health care delivery continuum. The text emphasizes the social determinants of health and how nurses can plan and implement health promotion and disease prevention interventions. It takes a holistic perspective, connecting human health behavior to the dynamic, ongoing interactions of the person, social factors, and the physical environment in which people are born, live, learn, play, work, and age. OpenStax Population Health for Nurses uses a logical, thematic organization that breaks down content into manageable chunks. It presents the material in 35 chapters, organized into 7 thematic units. The text defines and distinguishes among the interrelated nursing areas of population health, public health, and community health nursing, providing both historical context and up-to-date research to help students make connections across content that can inform practice. The result is a holistic approach that applies theoretical concepts to the practical assessment, diagnosis, planning, implementation, and evaluation steps of client care and community-tailored interventions.

Official OpenStax Reader: https://openstax.org/books/population-health/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Population_Health_for_Nurses_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Community Health & Nursing'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 303')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Population_Health_for_Nurses_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'University Physics Volume 3',
  'PHY 301',
  '300 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-3_-_WEB.pdf',
  'University Physics Volume 3 (PHY 301) — 300 Level University Course
Subject Area: Science | Department: Physics
Topics: Physics

Course Overview:
University Physics is a three-volume collection that meets the scope and sequence requirements for two- and three-semester calculus-based physics courses. Volume 1 covers mechanics, sound, oscillations, and waves. Volume 2 covers thermodynamics, electricity, and magnetism, and Volume 3 covers optics and modern physics. This textbook emphasizes connections between theory and application, making physics concepts interesting and accessible to students while maintaining the mathematical rigor inherent in the subject. Frequent, strong examples focus on how to approach a problem, how to work with the equations, and how to check and generalize the result.

Official OpenStax Reader: https://openstax.org/books/university-physics-volume-3/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-3_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Physics'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('PHY 301')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/university-physics-volume-3_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Introduction to Intellectual Property',
  'LAW 401',
  '400 Level • Business',
  'https://assets.openstax.org/oscms-prodcms/media/documents/introduction-intellectual-property_-_WEB.pdf',
  'Introduction to Intellectual Property (LAW 401) — 400 Level University Course
Subject Area: Business | Department: Intellectual Property & Law
Topics: Business Law and Ethics

Course Overview:
Introduction to Intellectual Property provides a clear, effective introduction to patents, copyright, trademarks, and trade secrets. The text may be used by students and instructors in formal courses, as well as those applying intellectual property considerations to entrepreneurship, marketing, law, computer science, engineering, design, or other fields. The luminaries involved with this project represent the forefront of knowledge and experience, and the material offers considerable examples and scenarios, as well as exercises and references. Introduction to Intellectual Property was originally developed by the Michelson 20MM Foundation, released under the title The Intangible Advantage. Presented by Gary K. Michelson, M.D.

Official OpenStax Reader: https://openstax.org/books/introduction-intellectual-property/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/introduction-intellectual-property_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Intellectual Property & Law'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('LAW 401')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/introduction-intellectual-property_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Additive Manufacturing Essentials',
  'MEE 401',
  '400 Level • Science',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Additive_Manufacturing_Essentials_-_WEB.pdf',
  'Additive Manufacturing Essentials (MEE 401) — 400 Level University Course
Subject Area: Science | Department: Engineering & Technology
Topics: Business Technologies, Additive Manufacturing Essentials

Course Overview:
Additive Manufacturing Essentials is an introduction to the core principles, technologies, and methods in the field of additive manufacturing. Rooted in industry practice and innovation, the material presents examples and approaches from an array of companies, equipment producers, and software developers. The book is designed to support readers from an array of fields and areas of study, including engineering, science, management, operations, entrepreneurship, and education. With a focus on understanding and selecting the best AM methods for diverse processes and organizations, Additive Manufacturing Essentials provides a working knowledge of the concepts and key applications of this critically important domain.

Official OpenStax Reader: https://openstax.org/books/additive-manufacturing-essentials/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Additive_Manufacturing_Essentials_-_WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Engineering & Technology'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('MEE 401')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Additive_Manufacturing_Essentials_-_WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Medical-Surgical Nursing',
  'NSC 401',
  '400 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Medical-Surgical_Nursing-WEB.pdf',
  'Medical-Surgical Nursing (NSC 401) — 400 Level University Course
Subject Area: Nursing | Department: Nursing Science
Topics: Medical-Surgical Nursing

Course Overview:
Medical-Surgical Nursing is a comprehensive and engaging resource for nursing students, equipping them with the essential knowledge and skills required to provide high-quality care. Building on the foundational knowledge and skills acquired in previous nursing courses, this textbook expands studentsâ learning with concepts in medical-surgical nursing. The offering provides the background to ensure that nursing students are well-versed in both the science and art of nursing, capable of critical thinking, clinical judgment, and compassionate care. Medical-Surgical Nursing encompasses a broad range of patient-care situations, from managing chronic conditions to providing postoperative care. The material includes concise explanations to facilitate understanding, as well as rich reviews of pathophysiology, ensuring students grasp essential concepts without becoming overwhelmed. Beyond theoretical knowledge, the text emphasizes the development of practical skills and competencies, and incorporates evidence-based best practices into each of its 38 chapters.

Official OpenStax Reader: https://openstax.org/books/medical-surgical-nursing/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Medical-Surgical_Nursing-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 401')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Medical-Surgical_Nursing-WEB.pdf'
);

INSERT INTO public.course_materials (
  course_name,
  course_code,
  course_title,
  file_url,
  file_content,
  institution,
  department
)
SELECT
  'Psychiatric-Mental Health Nursing',
  'NSC 402',
  '400 Level • Nursing',
  'https://assets.openstax.org/oscms-prodcms/media/documents/Psychiatric-Mental_Health_Nursing-WEB.pdf',
  'Psychiatric-Mental Health Nursing (NSC 402) — 400 Level University Course
Subject Area: Nursing | Department: Nursing & Mental Health
Topics: Psychiatric-Mental Health Nursing

Course Overview:
Psychiatric-Mental Health Nursing is designed to support a one-semester psychiatric-mental health nursing course offered at both two-year and four-year institutions. Serving students specializing in psychiatric nursing and those from other health disciplines, this learning resource integrates evidence-based practices with practical strategies for communication, readying students to build therapeutic relationships with patients and caregivers. Psychiatric-Mental Health Nursing uses a logical, thematic organization that breaks content down into manageable sections. Each unit is designed to foster a deep understanding of the biological, psychological, and social dimensions of mental health. The content helps students make meaningful connections between various psychiatric conditions and the corresponding nursing approaches. By focusing on tailored psychiatric interventions and emphasizing patient-centered approaches, Psychiatric-Mental Health Nursing equips students with the knowledge and skills necessary to navigate diverse mental health settings.

Official OpenStax Reader: https://openstax.org/books/psychiatric-mental-health/pages/1-introduction
Direct OpenStax Textbook PDF: https://assets.openstax.org/oscms-prodcms/media/documents/Psychiatric-Mental_Health_Nursing-WEB.pdf
Source: OpenStax (openstax.org/subjects) — Open Educational Resource (CC BY).',
  'OpenStax University OER',
  'Nursing & Mental Health'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('NSC 402')
     OR cm.file_url = 'https://assets.openstax.org/oscms-prodcms/media/documents/Psychiatric-Mental_Health_Nursing-WEB.pdf'
);
