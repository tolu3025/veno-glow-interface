-- Replace US-centric courses with Nigerian NUC CCMAS GST, Nigerian History, English, Government, and Commercial/IP Law courses

DELETE FROM public.course_materials
WHERE course_name IN (
  'American Government 4e',
  'American History',
  'U.S. History',
  'US History',
  'College Success',
  'College Success Concise',
  'Preparing for College Success',
  'Business Law I Essentials 2e',
  'Introduction to Intellectual Property'
)
OR course_name ILIKE '%College Success%'
OR course_name ILIKE '%U.S. History%'
OR course_name ILIKE '%American History%'
OR course_name ILIKE '%American Government%'
OR file_url LIKE '%American_Government%'
OR file_url LIKE '%US_History%'
OR file_url LIKE '%college-success%';

UPDATE public.course_materials
SET institution = 'Nigerian Universities OER (NUC)'
WHERE institution = 'OpenStax University OER';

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
  'Use of English and Communication Skills I',
  'GST 101',
  '100 Level • General Studies (GST)',
  'generated://nigerian-pdf/GST101',
  'COURSE: GST 101 - Use of English and Communication Skills I (100 Level, General Studies)

CHAPTER 1: COMMUNICATION AND STUDY LISTENING SKILLS
Communication is the systematic exchange of ideas, information, and feelings between a sender and a receiver through a shared channel. Effective academic listening requires concentration, distinguishing main ideas from supporting illustrations, recognizing discourse markers (such as "however", "consequently", "in contrast", and "furthermore"), and taking structured notes using the Cornell method or outlining. Active listening differs from passive hearing because the listener interprets meaning, evaluates arguments, and seeks clarification.

CHAPTER 2: READING COMPREHENSION AND STUDY STRATEGIES
Reading comprehension in Nigerian tertiary institutions relies on purposeful techniques:
- Skimming is rapid reading used to grasp the central idea or gist of a lecture handout or textbook chapter.
- Scanning is targeted reading used to locate specific facts, dates, definitions, or figures.
- Intensive reading applies the SQ3R method (Survey, Question, Read, Recite, Review) for deep examination preparation.
- Critical reading distinguishes facts from opinions, detects author bias, and evaluates supporting evidence.

CHAPTER 3: GRAMMAR, WORD CLASSES, AND CONCORD RULES
Grammatical accuracy is essential in Nigerian university examinations and WAEC/JAMB/UTME standards:
- Parts of Speech: Nouns, pronouns, verbs, adjectives, adverbs, prepositions, conjunctions, and interjections.
- Subject-Verb Agreement (Concord): A singular subject takes a singular verb (e.g., "The lecturer teaches well"), whereas a plural subject takes a plural verb.
- Rule of Proximity: When subjects are joined by "either...or" or "neither...nor", the verb agrees with the nearest subject (e.g., "Neither the dean nor the students were present").
- Accompaniment Expressions: Phrases introduced by "with", "as well as", "together with", or "along with" do not alter the number of the main subject (e.g., "The Vice-Chancellor, together with the Deans, has arrived").
- Indefinite Pronouns: "Everyone", "each", "nobody", "anybody", and "neither" take singular verbs.
- Collective Nouns: Words like "committee", "Senate", or "class" take a singular verb when acting as one unit, and a plural verb when members act individually.

CHAPTER 4: TENSE, ASPECT, AND COMMON ERRORS IN NIGERIAN ENGLISH
Tense locates an action in time (present, past, future), while aspect shows whether an action is progressive (continuous) or completed (perfect).
Common errors to avoid in formal academic writing:
- Avoid "return back" (use "return"), "repeat again" (use "repeat"), "discuss about" (use "discuss"), and "comprise of" (use "comprise").
- Distinguish uncountable nouns in Standard English: "equipment", "information", "furniture", "luggage", and "advice" do not take a plural "-s".
- Use "borrow" (receive temporarily) correctly as distinct from "lend" (give temporarily).

CHAPTER 5: PUNCTUATION, PARAGRAPHING, AND ESSAY WRITING
- A strong paragraph contains a clear topic sentence, unity (all sentences support one main idea), coherence (logical flow using transitional devices), and adequate development.
- Essay Types: Narrative (recounting events chronologically), Descriptive (creating vivid sensory details), Expository (explaining processes, causes, or classifications objectively), and Argumentative (persuading readers with reasoned claims and counter-arguments).
- Formal Letters: Require the writer''s address, date, recipient''s designation and address, formal salutation ("Dear Sir/Madam"), underlined/capitalized heading, concise body, and formal subscription ("Yours faithfully," followed by signature and full name).

CHAPTER 6: ORAL ENGLISH AND PHONETICS
Standard English contains 44 phonemes: 20 vowels (12 monophthongs such as /i:/ in "seat" vs /ɪ/ in "sit", and 8 diphthongs such as /eɪ/ in "cake") and 24 consonants (plosives, fricatives, affricates, nasals, approximants). Word stress changes meaning and grammatical class (e.g., IMport as noun vs imPORT as verb). Falling intonation signals declarative statements and wh-questions, while rising intonation signals yes/no questions and polite requests.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'General Studies (Use of English)'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 101')
     OR cm.file_url = 'generated://nigerian-pdf/GST101'
);

UPDATE public.course_materials
SET course_name = 'Use of English and Communication Skills I',
    course_title = '100 Level • General Studies (GST)',
    file_url = 'generated://nigerian-pdf/GST101',
    file_content = 'COURSE: GST 101 - Use of English and Communication Skills I (100 Level, General Studies)

CHAPTER 1: COMMUNICATION AND STUDY LISTENING SKILLS
Communication is the systematic exchange of ideas, information, and feelings between a sender and a receiver through a shared channel. Effective academic listening requires concentration, distinguishing main ideas from supporting illustrations, recognizing discourse markers (such as "however", "consequently", "in contrast", and "furthermore"), and taking structured notes using the Cornell method or outlining. Active listening differs from passive hearing because the listener interprets meaning, evaluates arguments, and seeks clarification.

CHAPTER 2: READING COMPREHENSION AND STUDY STRATEGIES
Reading comprehension in Nigerian tertiary institutions relies on purposeful techniques:
- Skimming is rapid reading used to grasp the central idea or gist of a lecture handout or textbook chapter.
- Scanning is targeted reading used to locate specific facts, dates, definitions, or figures.
- Intensive reading applies the SQ3R method (Survey, Question, Read, Recite, Review) for deep examination preparation.
- Critical reading distinguishes facts from opinions, detects author bias, and evaluates supporting evidence.

CHAPTER 3: GRAMMAR, WORD CLASSES, AND CONCORD RULES
Grammatical accuracy is essential in Nigerian university examinations and WAEC/JAMB/UTME standards:
- Parts of Speech: Nouns, pronouns, verbs, adjectives, adverbs, prepositions, conjunctions, and interjections.
- Subject-Verb Agreement (Concord): A singular subject takes a singular verb (e.g., "The lecturer teaches well"), whereas a plural subject takes a plural verb.
- Rule of Proximity: When subjects are joined by "either...or" or "neither...nor", the verb agrees with the nearest subject (e.g., "Neither the dean nor the students were present").
- Accompaniment Expressions: Phrases introduced by "with", "as well as", "together with", or "along with" do not alter the number of the main subject (e.g., "The Vice-Chancellor, together with the Deans, has arrived").
- Indefinite Pronouns: "Everyone", "each", "nobody", "anybody", and "neither" take singular verbs.
- Collective Nouns: Words like "committee", "Senate", or "class" take a singular verb when acting as one unit, and a plural verb when members act individually.

CHAPTER 4: TENSE, ASPECT, AND COMMON ERRORS IN NIGERIAN ENGLISH
Tense locates an action in time (present, past, future), while aspect shows whether an action is progressive (continuous) or completed (perfect).
Common errors to avoid in formal academic writing:
- Avoid "return back" (use "return"), "repeat again" (use "repeat"), "discuss about" (use "discuss"), and "comprise of" (use "comprise").
- Distinguish uncountable nouns in Standard English: "equipment", "information", "furniture", "luggage", and "advice" do not take a plural "-s".
- Use "borrow" (receive temporarily) correctly as distinct from "lend" (give temporarily).

CHAPTER 5: PUNCTUATION, PARAGRAPHING, AND ESSAY WRITING
- A strong paragraph contains a clear topic sentence, unity (all sentences support one main idea), coherence (logical flow using transitional devices), and adequate development.
- Essay Types: Narrative (recounting events chronologically), Descriptive (creating vivid sensory details), Expository (explaining processes, causes, or classifications objectively), and Argumentative (persuading readers with reasoned claims and counter-arguments).
- Formal Letters: Require the writer''s address, date, recipient''s designation and address, formal salutation ("Dear Sir/Madam"), underlined/capitalized heading, concise body, and formal subscription ("Yours faithfully," followed by signature and full name).

CHAPTER 6: ORAL ENGLISH AND PHONETICS
Standard English contains 44 phonemes: 20 vowels (12 monophthongs such as /i:/ in "seat" vs /ɪ/ in "sit", and 8 diphthongs such as /eɪ/ in "cake") and 24 consonants (plosives, fricatives, affricates, nasals, approximants). Word stress changes meaning and grammatical class (e.g., IMport as noun vs imPORT as verb). Falling intonation signals declarative statements and wh-questions, while rising intonation signals yes/no questions and polite requests.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'General Studies (Use of English)',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('GST 101');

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
  'Nigerian Peoples and Culture (Nigerian History)',
  'GST 102',
  '100 Level • General Studies (GST)',
  'generated://nigerian-pdf/GST102',
  'COURSE: GST 102 - Nigerian Peoples and Culture (100 Level, General Studies)

CHAPTER 1: PEOPLES OF NORTHERN NIGERIA AND SAVANNAH STATES
Nigeria is home to over 250 ethnic nationalities organized historically into centralized and non-centralized polities.
- Hausa City-States (Hausa Bakwai): Daura, Kano, Katsina, Zazzau (Zaria), Gobir, Rano, and Biram. According to the Bayajidda legend, Daura was the ancestral home of the Hausa states.
- Sokoto Caliphate (1804): Led by Sheikh Usman dan Fodio, the Fulani Jihad unified the Hausa states under Islamic jurisprudence (Sharia) with Emirates governed by Emirs under the Sultan of Sokoto and Emir of Gwandu. Key officials included the Waziri (prime minister), Galadima, Madawaki (commander of cavalry), and Alkali (judge).
- Kanem-Borno Empire: Flourished around Lake Chad under the Saifawa (Sefawa) dynasty and later the El-Kanemi dynasty, famous for Idris Alooma''s administrative reforms and Trans-Saharan trade.
- Middle Belt Peoples: Include the Tiv (acephalous lineage system led by Tor Tiv in modern times), Nupe (Etsu Nupe, Bida), Igala (Attah of Igala), Jukun (Aku Uka of Wukari), and Birom.

CHAPTER 2: PEOPLES OF SOUTHERN NIGERIA
- Yoruba Kingdoms: Centered at Ile-Ife (spiritual cradle under the Ooni) and the Old Oyo Empire (political powerhouse under the Alaafin). Oyo had built-in checks and balances: the Oyomesi (council of seven kingmakers led by the Bashorun) could compel a tyrannical Alaafin to commit suicide via the symbolic calabash of parrot eggs, while the Ogboni secret cult mediated between the Alaafin and Oyomesi.
- Benin Kingdom: Governed by the Oba of Benin with the Uzama (seven hereditary kingmakers) and Palace Chiefs. Benin attained international fame for brass/bronze casting (lost-wax method), guild organization, and the Benin Moat.
- Igbo Societies: Largely non-centralized (acephalous/segmentary) except communities like Onitsha, Nri, and Arochukwu. Governance rested on the Umunna (lineage), Council of Elders (Ama-ala / Ndichie), Age Grades, Ozo title holders, and Umuada (daughters of the lineage).
- Niger Delta & Cross River Peoples: Include the Ijaw (house system/canoe houses), Itsekiri (Olu of Warri), Urhobo, Ibibio, and Efik (Ekpe society and Nsibidi script).

CHAPTER 3: INDIGENOUS ARTS, RELIGION, AND CULTURAL HERITAGE
- Nok Terracotta (c. 500 BC – AD 200) in Kaduna/Plateau represents West Africa''s earliest known terracotta sculptures and early iron smelting.
- Igbo-Ukwu bronzes (c. 9th century AD) excavated by Thurstan Shaw reveal advanced bronze-casting and long-distance trade.
- Ile-Ife naturalistic terracotta and bronze heads (12th–15th centuries) and Benin royal ivory/bronze plaques (e.g., Queen Idia mask) showcase Nigeria''s rich artistic heritage.

CHAPTER 4: COLONIALISM, 1914 AMALGAMATION, AND NATIONALISM
- Lagos was annexed as a British Colony in 1861. In 1900, Britain created the Protectorate of Northern Nigeria and Protectorate of Southern Nigeria.
- On 1 January 1914, Sir Frederick (Lord) Lugard amalgamated the Northern and Southern Protectorates primarily for administrative convenience and fiscal balance, using Southern revenue surpluses to fund the North.
- Indirect Rule worked smoothly in the centralized North, partially in the West, and failed sharply in the East (leading to the 1929 Aba Women''s War against taxation and Warrant Chiefs).
- Nationalist Leaders: Herbert Macaulay (founder of NNDP 1923, "Father of Nigerian Nationalism"), Nnamdi Azikiwe (NCNC), Obafemi Awolowo (Action Group), Sir Ahmadu Bello (NPC), Anthony Enahoro (moved the 1953 motion for self-government in 1956), and Funmilayo Ransome-Kuti.

CHAPTER 5: INDEPENDENCE, REPUBLICANISM, AND NATIONAL INTEGRATION
- Nigeria attained political independence on 1 October 1960, with Sir Abubakar Tafawa Balewa as Prime Minister and Dr. Nnamdi Azikiwe as Governor-General (and first President on 1 October 1963 when Nigeria became a Republic).
- The Nigerian Civil War (1967–1970) ended with General Yakubu Gowon''s "No Victor, No Vanquished" policy and the Three Rs (Reconciliation, Rehabilitation, Reconstruction).
- Institutions fostering national integration include the National Youth Service Corps (NYSC, established May 1973), Federal Unity Colleges, and the Federal Character Principle under the 1999 Constitution.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'General Studies (Nigerian History & Culture)'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 102')
     OR cm.file_url = 'generated://nigerian-pdf/GST102'
);

UPDATE public.course_materials
SET course_name = 'Nigerian Peoples and Culture (Nigerian History)',
    course_title = '100 Level • General Studies (GST)',
    file_url = 'generated://nigerian-pdf/GST102',
    file_content = 'COURSE: GST 102 - Nigerian Peoples and Culture (100 Level, General Studies)

CHAPTER 1: PEOPLES OF NORTHERN NIGERIA AND SAVANNAH STATES
Nigeria is home to over 250 ethnic nationalities organized historically into centralized and non-centralized polities.
- Hausa City-States (Hausa Bakwai): Daura, Kano, Katsina, Zazzau (Zaria), Gobir, Rano, and Biram. According to the Bayajidda legend, Daura was the ancestral home of the Hausa states.
- Sokoto Caliphate (1804): Led by Sheikh Usman dan Fodio, the Fulani Jihad unified the Hausa states under Islamic jurisprudence (Sharia) with Emirates governed by Emirs under the Sultan of Sokoto and Emir of Gwandu. Key officials included the Waziri (prime minister), Galadima, Madawaki (commander of cavalry), and Alkali (judge).
- Kanem-Borno Empire: Flourished around Lake Chad under the Saifawa (Sefawa) dynasty and later the El-Kanemi dynasty, famous for Idris Alooma''s administrative reforms and Trans-Saharan trade.
- Middle Belt Peoples: Include the Tiv (acephalous lineage system led by Tor Tiv in modern times), Nupe (Etsu Nupe, Bida), Igala (Attah of Igala), Jukun (Aku Uka of Wukari), and Birom.

CHAPTER 2: PEOPLES OF SOUTHERN NIGERIA
- Yoruba Kingdoms: Centered at Ile-Ife (spiritual cradle under the Ooni) and the Old Oyo Empire (political powerhouse under the Alaafin). Oyo had built-in checks and balances: the Oyomesi (council of seven kingmakers led by the Bashorun) could compel a tyrannical Alaafin to commit suicide via the symbolic calabash of parrot eggs, while the Ogboni secret cult mediated between the Alaafin and Oyomesi.
- Benin Kingdom: Governed by the Oba of Benin with the Uzama (seven hereditary kingmakers) and Palace Chiefs. Benin attained international fame for brass/bronze casting (lost-wax method), guild organization, and the Benin Moat.
- Igbo Societies: Largely non-centralized (acephalous/segmentary) except communities like Onitsha, Nri, and Arochukwu. Governance rested on the Umunna (lineage), Council of Elders (Ama-ala / Ndichie), Age Grades, Ozo title holders, and Umuada (daughters of the lineage).
- Niger Delta & Cross River Peoples: Include the Ijaw (house system/canoe houses), Itsekiri (Olu of Warri), Urhobo, Ibibio, and Efik (Ekpe society and Nsibidi script).

CHAPTER 3: INDIGENOUS ARTS, RELIGION, AND CULTURAL HERITAGE
- Nok Terracotta (c. 500 BC – AD 200) in Kaduna/Plateau represents West Africa''s earliest known terracotta sculptures and early iron smelting.
- Igbo-Ukwu bronzes (c. 9th century AD) excavated by Thurstan Shaw reveal advanced bronze-casting and long-distance trade.
- Ile-Ife naturalistic terracotta and bronze heads (12th–15th centuries) and Benin royal ivory/bronze plaques (e.g., Queen Idia mask) showcase Nigeria''s rich artistic heritage.

CHAPTER 4: COLONIALISM, 1914 AMALGAMATION, AND NATIONALISM
- Lagos was annexed as a British Colony in 1861. In 1900, Britain created the Protectorate of Northern Nigeria and Protectorate of Southern Nigeria.
- On 1 January 1914, Sir Frederick (Lord) Lugard amalgamated the Northern and Southern Protectorates primarily for administrative convenience and fiscal balance, using Southern revenue surpluses to fund the North.
- Indirect Rule worked smoothly in the centralized North, partially in the West, and failed sharply in the East (leading to the 1929 Aba Women''s War against taxation and Warrant Chiefs).
- Nationalist Leaders: Herbert Macaulay (founder of NNDP 1923, "Father of Nigerian Nationalism"), Nnamdi Azikiwe (NCNC), Obafemi Awolowo (Action Group), Sir Ahmadu Bello (NPC), Anthony Enahoro (moved the 1953 motion for self-government in 1956), and Funmilayo Ransome-Kuti.

CHAPTER 5: INDEPENDENCE, REPUBLICANISM, AND NATIONAL INTEGRATION
- Nigeria attained political independence on 1 October 1960, with Sir Abubakar Tafawa Balewa as Prime Minister and Dr. Nnamdi Azikiwe as Governor-General (and first President on 1 October 1963 when Nigeria became a Republic).
- The Nigerian Civil War (1967–1970) ended with General Yakubu Gowon''s "No Victor, No Vanquished" policy and the Three Rs (Reconciliation, Rehabilitation, Reconstruction).
- Institutions fostering national integration include the National Youth Service Corps (NYSC, established May 1973), Federal Unity Colleges, and the Federal Character Principle under the 1999 Constitution.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'General Studies (Nigerian History & Culture)',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('GST 102');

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
  'Nigerian History, Constitution and Civic Education',
  'GST 103',
  '100 Level • General Studies (GST)',
  'generated://nigerian-pdf/GST103',
  'COURSE: GST 103 - Nigerian History, Constitution and Civic Education (100 Level, General Studies)

CHAPTER 1: COLONIAL AND POST-INDEPENDENCE CONSTITUTIONS OF NIGERIA
- Clifford Constitution (1922): Introduced the elective principle in Lagos (3 seats) and Calabar (1 seat), stimulating formation of the NNDP.
- Richards Constitution (1946): Created three regions (North, West, East) and Regional Houses of Assembly, laying the foundation for Nigerian regionalism.
- Macpherson Constitution (1951): Introduced broader Nigerian consultation and elected regional assemblies.
- Lyttelton Constitution (1954): Formally established federalism in Nigeria with Exclusive, Concurrent, and Residual legislative lists.
- Independence Constitution (1960) & Republican Constitution (1963): Replaced the British Queen with an indigenous ceremonial President while retaining the parliamentary Westminster system.
- 1979 Constitution (Second Republic): Switched Nigeria from parliamentary to the executive presidential system and introduced the Federal Character Principle.
- 1999 Constitution (as amended, Fourth Republic): Supremacy of the Constitution (Section 1), Fundamental Objectives and Directive Principles of State Policy (Chapter II), and Fundamental Human Rights (Chapter IV).

CHAPTER 2: ARMS OF GOVERNMENT AND FEDERALISM IN NIGERIA
- Executive Arm: Headed at the federal level by the President (Commander-in-Chief of the Armed Forces), Vice President, and Federal Executive Council (Ministers), and at state level by Governors across 36 States plus the FCT Abuja.
- Legislature (National Assembly): Bicameral body comprising the Senate (109 Senators — 3 per state and 1 for FCT) and House of Representatives (360 members). Makes laws on the Exclusive List (68 items: defence, currency, foreign affairs, aviation, mining) and Concurrent List.
- Judiciary: Interprets laws and settles disputes through the Supreme Court of Nigeria (apex court), Court of Appeal, Federal High Court, National Industrial Court, State High Courts, Sharia Courts of Appeal, and Customary Courts of Appeal.
- Local Government System: 774 constitutionally recognized Local Government Areas (Third Tier of Government).

CHAPTER 3: CITIZENSHIP, RIGHTS, AND CIVIC DUTIES
- Under Chapter III of the 1999 Constitution, Nigerian citizenship is acquired by birth, registration, or naturalization.
- Fundamental Rights (Chapter IV): Right to life, dignity of human person, personal liberty, fair hearing, privacy, freedom of thought/conscience/religion, freedom of expression, peaceful assembly and association, freedom of movement, and freedom from discrimination.
- Civic Duties (Section 24): Abiding by the Constitution, respecting national symbols (National Flag, Coat of Arms, National Anthem), defending Nigeria, paying taxes honestly, and participating in elections conducted by INEC.

CHAPTER 4: ANTI-CORRUPTION AGENCIES AND NIGERIA''S FOREIGN POLICY
- Key statutory accountability bodies in Nigeria include the Economic and Financial Crimes Commission (EFCC), Independent Corrupt Practices and Other Related Offences Commission (ICPC), and Code of Conduct Bureau (CCB).
- Africa remains the centerpiece of Nigeria''s foreign policy: Nigeria is a founding member of the Economic Community of West African States (ECOWAS, 1975), African Union (AU/OAU), Commonwealth of Nations, OPEC, and United Nations.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'General Studies (History & Civic Studies)'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 103')
     OR cm.file_url = 'generated://nigerian-pdf/GST103'
);

UPDATE public.course_materials
SET course_name = 'Nigerian History, Constitution and Civic Education',
    course_title = '100 Level • General Studies (GST)',
    file_url = 'generated://nigerian-pdf/GST103',
    file_content = 'COURSE: GST 103 - Nigerian History, Constitution and Civic Education (100 Level, General Studies)

CHAPTER 1: COLONIAL AND POST-INDEPENDENCE CONSTITUTIONS OF NIGERIA
- Clifford Constitution (1922): Introduced the elective principle in Lagos (3 seats) and Calabar (1 seat), stimulating formation of the NNDP.
- Richards Constitution (1946): Created three regions (North, West, East) and Regional Houses of Assembly, laying the foundation for Nigerian regionalism.
- Macpherson Constitution (1951): Introduced broader Nigerian consultation and elected regional assemblies.
- Lyttelton Constitution (1954): Formally established federalism in Nigeria with Exclusive, Concurrent, and Residual legislative lists.
- Independence Constitution (1960) & Republican Constitution (1963): Replaced the British Queen with an indigenous ceremonial President while retaining the parliamentary Westminster system.
- 1979 Constitution (Second Republic): Switched Nigeria from parliamentary to the executive presidential system and introduced the Federal Character Principle.
- 1999 Constitution (as amended, Fourth Republic): Supremacy of the Constitution (Section 1), Fundamental Objectives and Directive Principles of State Policy (Chapter II), and Fundamental Human Rights (Chapter IV).

CHAPTER 2: ARMS OF GOVERNMENT AND FEDERALISM IN NIGERIA
- Executive Arm: Headed at the federal level by the President (Commander-in-Chief of the Armed Forces), Vice President, and Federal Executive Council (Ministers), and at state level by Governors across 36 States plus the FCT Abuja.
- Legislature (National Assembly): Bicameral body comprising the Senate (109 Senators — 3 per state and 1 for FCT) and House of Representatives (360 members). Makes laws on the Exclusive List (68 items: defence, currency, foreign affairs, aviation, mining) and Concurrent List.
- Judiciary: Interprets laws and settles disputes through the Supreme Court of Nigeria (apex court), Court of Appeal, Federal High Court, National Industrial Court, State High Courts, Sharia Courts of Appeal, and Customary Courts of Appeal.
- Local Government System: 774 constitutionally recognized Local Government Areas (Third Tier of Government).

CHAPTER 3: CITIZENSHIP, RIGHTS, AND CIVIC DUTIES
- Under Chapter III of the 1999 Constitution, Nigerian citizenship is acquired by birth, registration, or naturalization.
- Fundamental Rights (Chapter IV): Right to life, dignity of human person, personal liberty, fair hearing, privacy, freedom of thought/conscience/religion, freedom of expression, peaceful assembly and association, freedom of movement, and freedom from discrimination.
- Civic Duties (Section 24): Abiding by the Constitution, respecting national symbols (National Flag, Coat of Arms, National Anthem), defending Nigeria, paying taxes honestly, and participating in elections conducted by INEC.

CHAPTER 4: ANTI-CORRUPTION AGENCIES AND NIGERIA''S FOREIGN POLICY
- Key statutory accountability bodies in Nigeria include the Economic and Financial Crimes Commission (EFCC), Independent Corrupt Practices and Other Related Offences Commission (ICPC), and Code of Conduct Bureau (CCB).
- Africa remains the centerpiece of Nigeria''s foreign policy: Nigeria is a founding member of the Economic Community of West African States (ECOWAS, 1975), African Union (AU/OAU), Commonwealth of Nations, OPEC, and United Nations.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'General Studies (History & Civic Studies)',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('GST 103');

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
  'Use of Library, Study Skills and ICT',
  'GST 104',
  '100 Level • General Studies (GST)',
  'generated://nigerian-pdf/GST104',
  'COURSE: GST 104 - Use of Library, Study Skills and ICT (100 Level, General Studies)

CHAPTER 1: TYPES OF LIBRARIES AND COLLECTIONS IN NIGERIA
- Academic Libraries: University, polytechnic, and college of education libraries supporting teaching and research (e.g., Kenneth Dike Library at UI, Kashim Ibrahim Library at ABU).
- National Library of Nigeria: Legal depository for every book published in Nigeria and issuer of ISBN and ISSN identifiers.
- Public, Special, and School Libraries: Serve community literacy, specialized research institutes (such as IITA, NIMR, NIIA), and secondary schools.

CHAPTER 2: LIBRARY CLASSIFICATION SCHEMES AND CATALOGUING
- Library of Congress Classification (LCC): Widely adopted by Nigerian universities; combines letters and numbers (e.g., Q for Science, QA for Mathematics, T for Technology, H for Social Sciences, K for Law, L for Education, Z for Bibliography).
- Dewey Decimal Classification (DDC): Uses ten numerical classes (000–999) common in public and school libraries.
- OPAC (Online Public Access Catalogue) enables students to search holdings by author, title, subject, or ISBN/call number.

CHAPTER 3: ACADEMIC INTEGRITY, REFERENCING, AND COPYRIGHT
- Avoiding Plagiarism: Always acknowledge borrowed words, statistics, or ideas via in-text citations and a reference list.
- Referencing Styles: APA (American Psychological Association, common in Social Sciences and Education), MLA (Humanities), IEEE (Engineering & Computing), and NALT/OSCOLA (Law).
- Nigerian Copyright Act protects original literary, musical, and artistic works while permitting limited fair dealing for private study and university research.

CHAPTER 4: TIME MANAGEMENT, CBT EXAMS, AND DIGITAL LITERACY
- Effective study planning balances lecture attendance, spaced repetition, past question drills, and group tutorials.
- ICT Foundations for Undergraduates: Cloud document backup, academic databases (AJOL, Google Scholar, NUC Virtual Library), cybersecurity hygiene, and Computer-Based Testing (CBT) pacing strategies.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'General Studies & Library Science'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('GST 104')
     OR cm.file_url = 'generated://nigerian-pdf/GST104'
);

UPDATE public.course_materials
SET course_name = 'Use of Library, Study Skills and ICT',
    course_title = '100 Level • General Studies (GST)',
    file_url = 'generated://nigerian-pdf/GST104',
    file_content = 'COURSE: GST 104 - Use of Library, Study Skills and ICT (100 Level, General Studies)

CHAPTER 1: TYPES OF LIBRARIES AND COLLECTIONS IN NIGERIA
- Academic Libraries: University, polytechnic, and college of education libraries supporting teaching and research (e.g., Kenneth Dike Library at UI, Kashim Ibrahim Library at ABU).
- National Library of Nigeria: Legal depository for every book published in Nigeria and issuer of ISBN and ISSN identifiers.
- Public, Special, and School Libraries: Serve community literacy, specialized research institutes (such as IITA, NIMR, NIIA), and secondary schools.

CHAPTER 2: LIBRARY CLASSIFICATION SCHEMES AND CATALOGUING
- Library of Congress Classification (LCC): Widely adopted by Nigerian universities; combines letters and numbers (e.g., Q for Science, QA for Mathematics, T for Technology, H for Social Sciences, K for Law, L for Education, Z for Bibliography).
- Dewey Decimal Classification (DDC): Uses ten numerical classes (000–999) common in public and school libraries.
- OPAC (Online Public Access Catalogue) enables students to search holdings by author, title, subject, or ISBN/call number.

CHAPTER 3: ACADEMIC INTEGRITY, REFERENCING, AND COPYRIGHT
- Avoiding Plagiarism: Always acknowledge borrowed words, statistics, or ideas via in-text citations and a reference list.
- Referencing Styles: APA (American Psychological Association, common in Social Sciences and Education), MLA (Humanities), IEEE (Engineering & Computing), and NALT/OSCOLA (Law).
- Nigerian Copyright Act protects original literary, musical, and artistic works while permitting limited fair dealing for private study and university research.

CHAPTER 4: TIME MANAGEMENT, CBT EXAMS, AND DIGITAL LITERACY
- Effective study planning balances lecture attendance, spaced repetition, past question drills, and group tutorials.
- ICT Foundations for Undergraduates: Cloud document backup, academic databases (AJOL, Google Scholar, NUC Virtual Library), cybersecurity hygiene, and Computer-Based Testing (CBT) pacing strategies.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'General Studies & Library Science',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('GST 104');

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
  'Nigerian Academic English, Grammar and Composition',
  'ENG 101',
  '100 Level • Humanities & English',
  'generated://nigerian-pdf/ENG101',
  'COURSE: ENG 101 - Nigerian Academic English, Grammar and Composition (100 Level, English)

CHAPTER 1: SENTENCE STRUCTURE AND CLAUSE ANALYSIS
- Simple Sentence: Contains one independent clause (Subject + Finite Verb).
- Compound Sentence: Joins two or more independent clauses with coordinating conjunctions (FANBOYS: for, and, nor, but, or, yet, so).
- Complex Sentence: Combines one main clause with one or more subordinate (noun, adjectival, or adverbial) clauses.
- Dangling and Misplaced Modifiers: Participial phrases must clearly modify the grammatical subject immediately following the comma.

CHAPTER 2: LEXIS, SEMANTICS, AND REGISTER
- Register denotes language variation according to field, mode, and tenor (e.g., legal register, medical register, engineering register, journalism).
- Synonyms, Antonyms, Idioms, and Collocations: Mastery of collocations (e.g., "commit a crime", "reach a consensus", "pay attention") improves comprehension and summary scores.
- Denotation vs Connotation: Literal dictionary meaning versus associative/cultural meaning in Nigerian literary and public discourse.

CHAPTER 3: SUMMARY WRITING AND COMPREHENSION TECHNIQUES
- Summary writing condenses passage ideas into clear, complete sentences in one''s own words, eliminating examples, repetitions, and figurative digressions.
- Comprehension answers must draw strictly from textual evidence, explaining figurative expressions (metaphor, simile, irony, personification, euphemism) in simple literal prose.

CHAPTER 4: ACADEMIC RESEARCH REPORTS AND PROPOSALS
- Structure of an undergraduate term paper or seminar report: Title, Abstract, Introduction & Problem Statement, Literature Review, Methodology, Findings/Discussion, Conclusion, and References.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'English and Literary Studies'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('ENG 101')
     OR cm.file_url = 'generated://nigerian-pdf/ENG101'
);

UPDATE public.course_materials
SET course_name = 'Nigerian Academic English, Grammar and Composition',
    course_title = '100 Level • Humanities & English',
    file_url = 'generated://nigerian-pdf/ENG101',
    file_content = 'COURSE: ENG 101 - Nigerian Academic English, Grammar and Composition (100 Level, English)

CHAPTER 1: SENTENCE STRUCTURE AND CLAUSE ANALYSIS
- Simple Sentence: Contains one independent clause (Subject + Finite Verb).
- Compound Sentence: Joins two or more independent clauses with coordinating conjunctions (FANBOYS: for, and, nor, but, or, yet, so).
- Complex Sentence: Combines one main clause with one or more subordinate (noun, adjectival, or adverbial) clauses.
- Dangling and Misplaced Modifiers: Participial phrases must clearly modify the grammatical subject immediately following the comma.

CHAPTER 2: LEXIS, SEMANTICS, AND REGISTER
- Register denotes language variation according to field, mode, and tenor (e.g., legal register, medical register, engineering register, journalism).
- Synonyms, Antonyms, Idioms, and Collocations: Mastery of collocations (e.g., "commit a crime", "reach a consensus", "pay attention") improves comprehension and summary scores.
- Denotation vs Connotation: Literal dictionary meaning versus associative/cultural meaning in Nigerian literary and public discourse.

CHAPTER 3: SUMMARY WRITING AND COMPREHENSION TECHNIQUES
- Summary writing condenses passage ideas into clear, complete sentences in one''s own words, eliminating examples, repetitions, and figurative digressions.
- Comprehension answers must draw strictly from textual evidence, explaining figurative expressions (metaphor, simile, irony, personification, euphemism) in simple literal prose.

CHAPTER 4: ACADEMIC RESEARCH REPORTS AND PROPOSALS
- Structure of an undergraduate term paper or seminar report: Title, Abstract, Introduction & Problem Statement, Literature Review, Methodology, Findings/Discussion, Conclusion, and References.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'English and Literary Studies',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('ENG 101');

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
  'Nigerian Government and Politics',
  'POL 201',
  '200 Level • Social Sciences & GST',
  'generated://nigerian-pdf/POL201',
  'COURSE: POL 201 - Nigerian Government and Politics (200 Level, Political Science)

CHAPTER 1: FOUNDATIONS OF THE NIGERIAN STATE
- Evolution from British colonial territories to a sovereign federation of 3 Regions (1960), 4 Regions (Mid-Western Region, 1963), 12 States (1967), 19 States (1976), 21 States (1987), 30 States (1991), and 36 States plus FCT Abuja (1996).
- Fiscal Federalism: Revenue allocation principles in Nigeria (Derivation — minimum 13% under Section 162(2) of the 1999 Constitution, Population, Equality of States, Landmass, and Internal Revenue Effort) administered via the Federation Account.

CHAPTER 2: POLITICAL PARTIES AND ELECTORAL POLITICS
- First Republic Parties: NCNC, Action Group (AG), NPC, NEPU, UMBC.
- Second Republic Parties: NPN, UPN, NPP, PRP, GNPP, NAP.
- Third Republic Two-Party Experiment: SDP and NRC under the 1993 transition.
- Fourth Republic Multiparty System: Conducted by the Independent National Electoral Commission (INEC) under the Electoral Act.

CHAPTER 3: MILITARY INTERVENTION AND DEMOCRATIC TRANSITIONS
- Causes of military coups in Nigeria (1966–1998): Ethno-regional polarization, census and election crises (1962/63 census, 1964 federal election, 1965 Western Region crisis), corruption, and intra-elite conflict.
- Key Military Administrations: Aguiyi-Ironsi, Yakubu Gowon, Murtala Mohammed / Olusegun Obasanjo (1979 handover), Muhammadu Buhari (1983–1985), Ibrahim Babangida, Sani Abacha, and Abdulsalami Abubakar (1999 transition to democracy).

CHAPTER 4: INTERGOVERNMENTAL RELATIONS AND PUBLIC POLICY
- Separation of powers and checks and balances among the Presidency, National Assembly, and Judiciary.
- Role of the Civil Service, Traditional Rulers, Civil Society Organizations, and Press in consolidating Nigerian democracy.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'Political Science & General Studies'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('POL 201')
     OR cm.file_url = 'generated://nigerian-pdf/POL201'
);

UPDATE public.course_materials
SET course_name = 'Nigerian Government and Politics',
    course_title = '200 Level • Social Sciences & GST',
    file_url = 'generated://nigerian-pdf/POL201',
    file_content = 'COURSE: POL 201 - Nigerian Government and Politics (200 Level, Political Science)

CHAPTER 1: FOUNDATIONS OF THE NIGERIAN STATE
- Evolution from British colonial territories to a sovereign federation of 3 Regions (1960), 4 Regions (Mid-Western Region, 1963), 12 States (1967), 19 States (1976), 21 States (1987), 30 States (1991), and 36 States plus FCT Abuja (1996).
- Fiscal Federalism: Revenue allocation principles in Nigeria (Derivation — minimum 13% under Section 162(2) of the 1999 Constitution, Population, Equality of States, Landmass, and Internal Revenue Effort) administered via the Federation Account.

CHAPTER 2: POLITICAL PARTIES AND ELECTORAL POLITICS
- First Republic Parties: NCNC, Action Group (AG), NPC, NEPU, UMBC.
- Second Republic Parties: NPN, UPN, NPP, PRP, GNPP, NAP.
- Third Republic Two-Party Experiment: SDP and NRC under the 1993 transition.
- Fourth Republic Multiparty System: Conducted by the Independent National Electoral Commission (INEC) under the Electoral Act.

CHAPTER 3: MILITARY INTERVENTION AND DEMOCRATIC TRANSITIONS
- Causes of military coups in Nigeria (1966–1998): Ethno-regional polarization, census and election crises (1962/63 census, 1964 federal election, 1965 Western Region crisis), corruption, and intra-elite conflict.
- Key Military Administrations: Aguiyi-Ironsi, Yakubu Gowon, Murtala Mohammed / Olusegun Obasanjo (1979 handover), Muhammadu Buhari (1983–1985), Ibrahim Babangida, Sani Abacha, and Abdulsalami Abubakar (1999 transition to democracy).

CHAPTER 4: INTERGOVERNMENTAL RELATIONS AND PUBLIC POLICY
- Separation of powers and checks and balances among the Presidency, National Assembly, and Judiciary.
- Role of the Civil Service, Traditional Rulers, Civil Society Organizations, and Press in consolidating Nigerian democracy.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'Political Science & General Studies',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('POL 201');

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
  'History of Nigeria (Earliest Times to Contemporary Era)',
  'HIS 202',
  '200 Level • Humanities & Nigerian History',
  'generated://nigerian-pdf/HIS202',
  'COURSE: HIS 202 - History of Nigeria (200 Level, History and International Studies)

CHAPTER 1: EARLY ARCHAEOLOGICAL AND IRON-AGE CENTERS
- Evidence of early human habitation at Iwo Eleru (Ondo State), Daima (Borno), Nok (Plateau/Kaduna), Igbo-Ukwu (Anambra), and Ile-Ife (Osun).
- Transition from Stone Age hunting and gathering to sedentary agriculture (yam, oil palm, millet, sorghum) and ironworking technology.

CHAPTER 2: NINETEENTH-CENTURY TRANSFORMATIONS
- Abolition of the Atlantic slave trade and the transition to "legitimate commerce" in palm oil and palm kernels across the Oil Rivers (Niger Delta).
- The Yoruba Wars following the collapse of Old Oyo (leading to founding of Ibadan, Abeokuta, and Ijaye) and the Sokoto Jihad in Northern Nigeria.
- Christian Missionary activities (CMS, Methodist, Baptist, Catholic) in Badagry, Abeokuta, Calabar, and Onitsha; Bishop Samuel Ajayi Crowther''s translation and educational legacy.

CHAPTER 3: COLONIAL ECONOMY AND SOCIAL CHANGE (1900–1960)
- British conquest of Sokoto, Kano, Benin (1897), and Arochukwu (1901–1902).
- Cash crop orientation (cocoa in the West, groundnuts and cotton in the North, palm produce in the East) connected by colonial railways from Lagos-Kano and Port Harcourt-Enugu.
- Urbanization, Western education, trade unionism (1945 General Strike led by Michael Imoudu), and nationalist press (West African Pilot, Lagos Daily News).

CHAPTER 4: POST-INDEPENDENCE NIGERIA (1960 TO PRESENT)
- First Republic economic planning, the 1967–1970 Civil War, creation of states, and the 1970s petroleum boom.
- Economic restructuring: Operation Feed the Nation, Green Revolution, austerity measures, and Structural Adjustment Programme (SAP, 1986).
- Democratic continuity since 29 May 1999, telecommunications and banking reforms, diversification challenges, and contemporary governance.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'History and International Studies'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('HIS 202')
     OR cm.file_url = 'generated://nigerian-pdf/HIS202'
);

UPDATE public.course_materials
SET course_name = 'History of Nigeria (Earliest Times to Contemporary Era)',
    course_title = '200 Level • Humanities & Nigerian History',
    file_url = 'generated://nigerian-pdf/HIS202',
    file_content = 'COURSE: HIS 202 - History of Nigeria (200 Level, History and International Studies)

CHAPTER 1: EARLY ARCHAEOLOGICAL AND IRON-AGE CENTERS
- Evidence of early human habitation at Iwo Eleru (Ondo State), Daima (Borno), Nok (Plateau/Kaduna), Igbo-Ukwu (Anambra), and Ile-Ife (Osun).
- Transition from Stone Age hunting and gathering to sedentary agriculture (yam, oil palm, millet, sorghum) and ironworking technology.

CHAPTER 2: NINETEENTH-CENTURY TRANSFORMATIONS
- Abolition of the Atlantic slave trade and the transition to "legitimate commerce" in palm oil and palm kernels across the Oil Rivers (Niger Delta).
- The Yoruba Wars following the collapse of Old Oyo (leading to founding of Ibadan, Abeokuta, and Ijaye) and the Sokoto Jihad in Northern Nigeria.
- Christian Missionary activities (CMS, Methodist, Baptist, Catholic) in Badagry, Abeokuta, Calabar, and Onitsha; Bishop Samuel Ajayi Crowther''s translation and educational legacy.

CHAPTER 3: COLONIAL ECONOMY AND SOCIAL CHANGE (1900–1960)
- British conquest of Sokoto, Kano, Benin (1897), and Arochukwu (1901–1902).
- Cash crop orientation (cocoa in the West, groundnuts and cotton in the North, palm produce in the East) connected by colonial railways from Lagos-Kano and Port Harcourt-Enugu.
- Urbanization, Western education, trade unionism (1945 General Strike led by Michael Imoudu), and nationalist press (West African Pilot, Lagos Daily News).

CHAPTER 4: POST-INDEPENDENCE NIGERIA (1960 TO PRESENT)
- First Republic economic planning, the 1967–1970 Civil War, creation of states, and the 1970s petroleum boom.
- Economic restructuring: Operation Feed the Nation, Green Revolution, austerity measures, and Structural Adjustment Programme (SAP, 1986).
- Democratic continuity since 29 May 1999, telecommunications and banking reforms, diversification challenges, and contemporary governance.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'History and International Studies',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('HIS 202');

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
  'Nigerian Commercial and Business Law',
  'LAW 301',
  '300 Level • Business & Nigerian Law',
  'generated://nigerian-pdf/LAW301',
  'COURSE: LAW 301 - Nigerian Commercial and Business Law (300 Level, Business Law)

CHAPTER 1: SOURCES OF NIGERIAN BUSINESS LAW
- Received English Law (Common Law, Doctrines of Equity, and Statutes of General Application in force on 1 January 1900), Nigerian Legislation (Acts of the National Assembly & State Laws), Case Law (Judicial Precedent), Customary Law, and Islamic Law.
- Hierarchy of Nigerian Courts: Supreme Court, Court of Appeal, Federal High Court, State High Courts, Magistrate/District Courts.

CHAPTER 2: NIGERIAN LAW OF CONTRACT
- Essential Elements of a Valid Contract: Offer, Acceptance, Consideration (must be sufficient, need not be adequate), Intention to Create Legal Relations, and Capacity to Contract.
- Vitiating Elements: Mistake, Misrepresentation, Duress, Undue Influence, and Illegality.
- Discharge of Contract: By performance, agreement, frustration, or breach; remedies include damages, specific performance, injunction, and quantum meruit.

CHAPTER 3: SALE OF GOODS, AGENCY, AND HIRE PURCHASE
- Sale of Goods Act 1893 / State Sale of Goods Laws: Implied conditions as to title, description, fitness for purpose, and merchantable quality; transfer of property and risk.
- Law of Agency: Creation by express appointment, implication, necessity, or ratification; duties of principal and agent.
- Hire Purchase Act (Cap H4 LFN 2004): Distinguishes hire purchase (option to purchase) from conditional sale and credit sale; protects hirers against wrongful repossession once relevant proportion is paid.

CHAPTER 4: COMPANY LAW AND CORPORATE GOVERNANCE (CAMA 2020)
- Administered by the Corporate Affairs Commission (CAC) under the Companies and Allied Matters Act (CAMA 2020).
- Business Structures: Sole Proprietorship (Business Name), Partnership / Limited Liability Partnership (LLP), Private Company Limited by Shares (Ltd), Public Company (PLC), and Incorporated Trustees.
- Doctrine of Corporate Personality (Salomon v Salomon) and lifting the veil of incorporation.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'Commercial and Business Law'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('LAW 301')
     OR cm.file_url = 'generated://nigerian-pdf/LAW301'
);

UPDATE public.course_materials
SET course_name = 'Nigerian Commercial and Business Law',
    course_title = '300 Level • Business & Nigerian Law',
    file_url = 'generated://nigerian-pdf/LAW301',
    file_content = 'COURSE: LAW 301 - Nigerian Commercial and Business Law (300 Level, Business Law)

CHAPTER 1: SOURCES OF NIGERIAN BUSINESS LAW
- Received English Law (Common Law, Doctrines of Equity, and Statutes of General Application in force on 1 January 1900), Nigerian Legislation (Acts of the National Assembly & State Laws), Case Law (Judicial Precedent), Customary Law, and Islamic Law.
- Hierarchy of Nigerian Courts: Supreme Court, Court of Appeal, Federal High Court, State High Courts, Magistrate/District Courts.

CHAPTER 2: NIGERIAN LAW OF CONTRACT
- Essential Elements of a Valid Contract: Offer, Acceptance, Consideration (must be sufficient, need not be adequate), Intention to Create Legal Relations, and Capacity to Contract.
- Vitiating Elements: Mistake, Misrepresentation, Duress, Undue Influence, and Illegality.
- Discharge of Contract: By performance, agreement, frustration, or breach; remedies include damages, specific performance, injunction, and quantum meruit.

CHAPTER 3: SALE OF GOODS, AGENCY, AND HIRE PURCHASE
- Sale of Goods Act 1893 / State Sale of Goods Laws: Implied conditions as to title, description, fitness for purpose, and merchantable quality; transfer of property and risk.
- Law of Agency: Creation by express appointment, implication, necessity, or ratification; duties of principal and agent.
- Hire Purchase Act (Cap H4 LFN 2004): Distinguishes hire purchase (option to purchase) from conditional sale and credit sale; protects hirers against wrongful repossession once relevant proportion is paid.

CHAPTER 4: COMPANY LAW AND CORPORATE GOVERNANCE (CAMA 2020)
- Administered by the Corporate Affairs Commission (CAC) under the Companies and Allied Matters Act (CAMA 2020).
- Business Structures: Sole Proprietorship (Business Name), Partnership / Limited Liability Partnership (LLP), Private Company Limited by Shares (Ltd), Public Company (PLC), and Incorporated Trustees.
- Doctrine of Corporate Personality (Salomon v Salomon) and lifting the veil of incorporation.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'Commercial and Business Law',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('LAW 301');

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
  'Nigerian Intellectual Property Law',
  'LAW 401',
  '400 Level • Business & Intellectual Property Law',
  'generated://nigerian-pdf/LAW401',
  'COURSE: LAW 401 - Nigerian Intellectual Property Law (400 Level, Law & Business)

CHAPTER 1: OVERVIEW OF INTELLECTUAL PROPERTY IN NIGERIA
- Intellectual Property (IP) protects creations of the mind through exclusive statutory rights administered in Nigeria by the Nigerian Copyright Commission (NCC) and the Trademarks, Patents and Designs Registry under the Federal Ministry of Industry, Trade and Investment.
- Exclusive Jurisdiction: Section 251(1)(f) of the 1999 Constitution vests exclusive original jurisdiction over federal IP disputes in the Federal High Court of Nigeria.

CHAPTER 2: COPYRIGHT ACT 2022 (NIGERIA)
- Eligible Works: Literary works (including software), musical works, artistic works, audiovisual works, sound recordings, and broadcasts.
- Criteria: Originality and fixation in a definite medium of expression. Copyright protection arises automatically without mandatory registration, though NCC registration provides evidentiary benefits.
- Moral Rights vs Economic Rights; Fair Dealing exceptions for research, private study, criticism, review, and educational instruction.

CHAPTER 3: TRADEMARKS, PASSING OFF, AND BRANDING
- Governed by the Trademarks Act (Cap T13 LFN 2004): Registration grants exclusive right to use a mark in connection with goods/services across Nice Classification classes.
- Unregistered marks are protected under the common law tort of Passing Off (Nigerian classic elements: Goodwill, Misrepresentation, Damage).

CHAPTER 4: PATENTS AND INDUSTRIAL DESIGNS IN NIGERIA
- Governed by the Patents and Designs Act (Cap P2 LFN 2004): An invention is patentable if it is new (novel), results from inventive activity, and is capable of industrial application.
- Patent duration in Nigeria is 20 years subject to annual renewal fees; Industrial Designs protect non-functional aesthetic configurations for renewable 5-year terms up to 15 years.',
  'Nigerian Universities Curriculum (NUC CCMAS)',
  'Commercial & Intellectual Property Law'
WHERE NOT EXISTS (
  SELECT 1 FROM public.course_materials cm
  WHERE UPPER(cm.course_code) = UPPER('LAW 401')
     OR cm.file_url = 'generated://nigerian-pdf/LAW401'
);

UPDATE public.course_materials
SET course_name = 'Nigerian Intellectual Property Law',
    course_title = '400 Level • Business & Intellectual Property Law',
    file_url = 'generated://nigerian-pdf/LAW401',
    file_content = 'COURSE: LAW 401 - Nigerian Intellectual Property Law (400 Level, Law & Business)

CHAPTER 1: OVERVIEW OF INTELLECTUAL PROPERTY IN NIGERIA
- Intellectual Property (IP) protects creations of the mind through exclusive statutory rights administered in Nigeria by the Nigerian Copyright Commission (NCC) and the Trademarks, Patents and Designs Registry under the Federal Ministry of Industry, Trade and Investment.
- Exclusive Jurisdiction: Section 251(1)(f) of the 1999 Constitution vests exclusive original jurisdiction over federal IP disputes in the Federal High Court of Nigeria.

CHAPTER 2: COPYRIGHT ACT 2022 (NIGERIA)
- Eligible Works: Literary works (including software), musical works, artistic works, audiovisual works, sound recordings, and broadcasts.
- Criteria: Originality and fixation in a definite medium of expression. Copyright protection arises automatically without mandatory registration, though NCC registration provides evidentiary benefits.
- Moral Rights vs Economic Rights; Fair Dealing exceptions for research, private study, criticism, review, and educational instruction.

CHAPTER 3: TRADEMARKS, PASSING OFF, AND BRANDING
- Governed by the Trademarks Act (Cap T13 LFN 2004): Registration grants exclusive right to use a mark in connection with goods/services across Nice Classification classes.
- Unregistered marks are protected under the common law tort of Passing Off (Nigerian classic elements: Goodwill, Misrepresentation, Damage).

CHAPTER 4: PATENTS AND INDUSTRIAL DESIGNS IN NIGERIA
- Governed by the Patents and Designs Act (Cap P2 LFN 2004): An invention is patentable if it is new (novel), results from inventive activity, and is capable of industrial application.
- Patent duration in Nigeria is 20 years subject to annual renewal fees; Industrial Designs protect non-functional aesthetic configurations for renewable 5-year terms up to 15 years.',
    institution = 'Nigerian Universities Curriculum (NUC CCMAS)',
    department = 'Commercial & Intellectual Property Law',
    updated_at = now()
WHERE UPPER(course_code) = UPPER('LAW 401');
