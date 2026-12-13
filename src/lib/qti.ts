// Builds the QTI 1.2 package Canvas imports under Settings → Import Course Content → "QTI .zip file".
// Images go in web_resources/ and are referenced through $IMS-CC-FILEBASE$, the way Canvas's own
// quiz export does; Canvas copies them into the course's Files on import.

import JSZip from 'jszip';
import { escapeHtml, escapeXml } from './html';
import { isOpen, questionKey, quizToJson, validateQuiz } from './quiz';
import { equationImageMath, latexMath, type RenderMath } from './math';
import { formatRichText } from './richtext';
import { formatPoints, questionPoints, totalOf, type Scoring } from './scoring';
import type { Quiz, QuizImage, QuizQuestion, RenderCode } from './types';
import { widgetFallbackHtml } from './widgets/spec';
import { includeNotice, studentNoticeHtml, type StudentNotice } from './widgets/notice';

export interface ExportOptions {
  renderCode: RenderCode;
  defaultLanguage: string;
  /** Points for each question with 'each' scoring (the default); see lib/scoring. */
  pointsPerQuestion: number;
  scoring?: Scoring;
  /** The quiz's points with 'even' or 'weighted' scoring. */
  totalPoints?: number;
  /** -1 for unlimited. */
  allowedAttempts: number;
  /** Let Canvas reshuffle answers for each student. */
  shuffleAnswers: boolean;
  images?: QuizImage[];
  random?: () => number;
  /** Anything more to keep in the zip for opening it here again (the quiz's setup). */
  setup?: unknown;
  /** Equations as LaTeX for Canvas's MathJax (the default), or as Canvas equation images. */
  equations?: EquationStyle;
  /** Whether the quiz's description asks students to turn on the extension first (default: when it has interactive parts or written answers). */
  studentNotice?: StudentNotice;
  /** Where students get the extension; the Chrome Web Store when empty. */
  extensionLink?: string;
}

export type EquationStyle = 'latex' | 'image';

export const mathFor = (style: EquationStyle | undefined): RenderMath => (style === 'image' ? equationImageMath : latexMath);

export interface ImageRef {
  src: string;
  alt: string;
}

interface PackagedImage {
  image: QuizImage;
  zipPath: string;
  src: string;
}

const MEDIA_FOLDER = 'Uploaded Media';
const pad = (n: number) => String(n).padStart(2, '0');

/** QTI identifiers: letters, digits, underscore and hyphen only. */
export function toIdentifier(name: string): string {
  const id = name.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return /^[A-Za-z_]/.test(id) ? id : `quiz_${id || 'export'}`;
}

/** File names Chrome accepts for a download. */
export function toFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|~\x00-\x1f]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '') || 'quiz';
}

function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

function safeImageName(image: QuizImage): string {
  const ext = EXTENSIONS[image.type] ?? (image.name.split('.').pop() || 'png').toLowerCase();
  const base = image.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `${base || 'image'}.${ext}`;
}

/** Images per question index, with unique file names inside the zip. */
function packageImages(quiz: Quiz, images: QuizImage[]): Map<number, PackagedImage[]> {
  const byKey = new Map<string, QuizImage[]>();
  for (const image of [...images].sort((a, b) => a.addedAt - b.addedAt)) {
    const list = byKey.get(image.questionKey) ?? [];
    list.push(image);
    byKey.set(image.questionKey, list);
  }
  const used = new Set<string>();
  const result = new Map<number, PackagedImage[]>();
  quiz.questions.forEach((question, index) => {
    const attached = byKey.get(questionKey(question)) ?? [];
    const packaged = attached.map(image => {
      let fileName = `q${pad(index + 1)}-${safeImageName(image)}`;
      for (let n = 2; used.has(fileName); n++) {
        fileName = fileName.replace(/(-\d+)?(\.[^.]+)$/, `-${n}$2`);
      }
      used.add(fileName);
      return {
        image,
        zipPath: `web_resources/${MEDIA_FOLDER}/${fileName}`,
        src: `$IMS-CC-FILEBASE$/${encodeURIComponent(MEDIA_FOLDER)}/${encodeURIComponent(fileName)}`,
      };
    });
    if (packaged.length) {
      result.set(index, packaged);
    }
  });
  return result;
}

/** The question as Canvas will show it: text, code and images. Also used by the preview. */
export function renderQuestionHtml(
  question: QuizQuestion,
  renderCode: RenderCode,
  defaultLanguage: string,
  images: ImageRef[] = [],
  renderMath: RenderMath = latexMath,
): string {
  const pictures = images
    // Centered under the question: Canvas keeps inline text-align, and the image stays inline so it follows it.
    .map(img => `<p style="text-align:center;"><img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" style="max-width:100%;height:auto;"></p>`)
    .join('');
  const widget = question.interactive ? widgetFallbackHtml(question.interactive) : '';
  return formatRichText(question.question, renderCode, defaultLanguage, renderMath) + pictures + widget;
}

const cdata = (html: string) => `<mattext texttype="text/html"><![CDATA[${html.replace(/]]>/g, ']]]]><![CDATA[>')}]]></mattext>`;

export function buildAssessmentXML(quiz: Quiz, identifier: string, options: ExportOptions, packaged = new Map<number, PackagedImage[]>()): string {
  const { renderCode, defaultLanguage, allowedAttempts, random } = options;
  const points = questionPoints(quiz, options);
  const math = mathFor(options.equations);
  const rich = (text: string) => formatRichText(text, renderCode, defaultLanguage, math);

  const items = quiz.questions.map((question, index) => {
    const questionId = `${identifier}_qno_${pad(index + 1)}`;
    if (isOpen(question)) {
      return essayItem(question, index, questionId, points[index]!, options, packaged, math);
    }
    // Shuffle so the correct answer is not always where the AI put it.
    const choices = shuffle(question.options, random).map(([text, marker, feedback], i) => ({
      id: `${questionId}_choice_${pad(i + 1)}`,
      text,
      correct: marker === '*',
      feedback,
    }));
    const correct = choices.find(choice => choice.correct)!;
    const withFeedback = choices.filter(choice => choice.feedback.trim());
    const images = (packaged.get(index) ?? []).map(p => ({ src: p.src, alt: p.image.alt }));

    return `
      <item ident="${questionId}" title="Question ${index + 1}">
        <itemmetadata>
          <qtimetadata>
            <qtimetadatafield>
              <fieldlabel>question_type</fieldlabel>
              <fieldentry>multiple_choice_question</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>points_possible</fieldlabel>
              <fieldentry>${formatPoints(points[index]!)}</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>original_answer_ids</fieldlabel>
              <fieldentry>${choices.map(choice => choice.id).join(',')}</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>assessment_question_identifierref</fieldlabel>
              <fieldentry>${questionId}_assessment_question_identifierref</fieldentry>
            </qtimetadatafield>
          </qtimetadata>
        </itemmetadata>
        <presentation>
          <material>
            ${cdata(renderQuestionHtml(question, renderCode, defaultLanguage, images, math))}
          </material>
          <response_lid ident="response1" rcardinality="Single">
            <render_choice>${choices.map(choice => `
              <response_label ident="${choice.id}">
                <material>
                  ${cdata(rich(choice.text))}
                </material>
              </response_label>`).join('')}
            </render_choice>
          </response_lid>
        </presentation>
        <resprocessing>
          <outcomes>
            <decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/>
          </outcomes>${withFeedback.map(choice => `
          <respcondition continue="Yes">
            <conditionvar>
              <varequal respident="response1">${choice.id}</varequal>
            </conditionvar>
            <displayfeedback feedbacktype="Response" linkrefid="${choice.id}_fb"/>
          </respcondition>`).join('')}
          <respcondition continue="No">
            <conditionvar>
              <varequal respident="response1">${correct.id}</varequal>
            </conditionvar>
            <setvar action="Set" varname="SCORE">100</setvar>
          </respcondition>
        </resprocessing>${withFeedback.map(choice => `
        <itemfeedback ident="${choice.id}_fb">
          <flow_mat>
            <material>
              ${cdata(rich(choice.feedback))}
            </material>
          </flow_mat>
        </itemfeedback>`).join('')}
      </item>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/ims_qtiasiv1p2 http://www.imsglobal.org/xsd/ims_qtiasiv1p2p1.xsd">
  <assessment ident="${ASSESSMENT_IDENT}" title="${escapeXml(quiz.title)}">
    <qtimetadata>
      <qtimetadatafield>
        <fieldlabel>cc_maxattempts</fieldlabel>
        <fieldentry>${allowedAttempts === -1 ? 'unlimited' : allowedAttempts}</fieldentry>
      </qtimetadatafield>
    </qtimetadata>
    <section ident="root_section">${items.join('')}
    </section>
  </assessment>
</questestinterop>`;
}

/** An open-ended question: a Canvas essay question, graded by hand; the model answer is its general feedback. */
function essayItem(question: QuizQuestion, index: number, questionId: string, points: number, options: ExportOptions, packaged: Map<number, PackagedImage[]>, math: RenderMath): string {
  const { renderCode, defaultLanguage } = options;
  const images = (packaged.get(index) ?? []).map(p => ({ src: p.src, alt: p.image.alt }));
  const answer = (question.answer ?? '').trim();
  return `
      <item ident="${questionId}" title="Question ${index + 1}">
        <itemmetadata>
          <qtimetadata>
            <qtimetadatafield>
              <fieldlabel>question_type</fieldlabel>
              <fieldentry>essay_question</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>points_possible</fieldlabel>
              <fieldentry>${formatPoints(points)}</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>original_answer_ids</fieldlabel>
              <fieldentry></fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>assessment_question_identifierref</fieldlabel>
              <fieldentry>${questionId}_assessment_question_identifierref</fieldentry>
            </qtimetadatafield>
          </qtimetadata>
        </itemmetadata>
        <presentation>
          <material>
            ${cdata(renderQuestionHtml(question, renderCode, defaultLanguage, images, math))}
          </material>
          <response_str ident="response1" rcardinality="Single">
            <render_fib>
              <response_label ident="answer1" rshuffle="No"/>
            </render_fib>
          </response_str>
        </presentation>
        <resprocessing>
          <outcomes>
            <decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/>
          </outcomes>${answer ? `
          <respcondition continue="Yes">
            <conditionvar>
              <other/>
            </conditionvar>
            <displayfeedback feedbacktype="Response" linkrefid="general_fb"/>
          </respcondition>` : ''}
          <respcondition continue="No">
            <conditionvar>
              <other/>
            </conditionvar>
          </respcondition>
        </resprocessing>${answer ? `
        <itemfeedback ident="general_fb">
          <flow_mat>
            <material>
              ${cdata(formatRichText(answer, renderCode, defaultLanguage, math))}
            </material>
          </flow_mat>
        </itemfeedback>` : ''}
      </item>`;
}

/** The assessment's ident in assessment.xml; Canvas takes it as the quiz's migration id. */
export const ASSESSMENT_IDENT = 'assessment';
/**
 * Where the quiz's settings and description go. Canvas reads this file only when the manifest gives it
 * as "<assessment ident>/assessment_meta.xml" (lib/cc/importer/canvas/quiz_metadata_converter.rb);
 * at the top of the zip it is skipped, and with it the description and the notice to students.
 */
export const META_PATH = `${ASSESSMENT_IDENT}/assessment_meta.xml`;

export function buildManifestXML(images: PackagedImage[] = []): string {
  const today = new Date().toISOString().split('T')[0];
  const imageResources = images.map((p, i) => `
    <resource identifier="media_${pad(i + 1)}" type="webcontent" href="${escapeXml(p.zipPath)}">
      <file href="${escapeXml(p.zipPath)}"/>
    </resource>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="assessment" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1" xmlns:imsmd="http://www.imsglobal.org/xsd/imsmd_v1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1 http://www.imsglobal.org/xsd/imscp_v1p1.xsd http://www.imsglobal.org/xsd/imsmd_v1p2 http://www.imsglobal.org/xsd/imsmd_v1p2p2.xsd">
  <metadata>
    <schema>IMS Content</schema>
    <schemaversion>1.1.3</schemaversion>
    <imsmd:lom>
      <imsmd:general>
        <imsmd:title>
          <imsmd:string>QTI quiz made with QTIQuiz Creator</imsmd:string>
        </imsmd:title>
      </imsmd:general>
      <imsmd:lifeCycle>
        <imsmd:contribute>
          <imsmd:date>
            <imsmd:dateTime>${today}</imsmd:dateTime>
          </imsmd:date>
        </imsmd:contribute>
      </imsmd:lifeCycle>
    </imsmd:lom>
  </metadata>
  <organizations/>
  <resources>
    <resource identifier="assessment" type="imsqti_xmlv1p2">
      <file href="assessment.xml"/>
      <dependency identifierref="assessment_dependency"/>
    </resource>
    <resource identifier="assessment_dependency" type="associatedcontent/imscc_xmlv1p1/learning-application-resource" href="${META_PATH}">
      <file href="${META_PATH}"/>
    </resource>${imageResources}
  </resources>
</manifest>`;
}

export function buildMetaXML(quiz: Quiz, identifier: string, options: Pick<ExportOptions, 'pointsPerQuestion' | 'scoring' | 'totalPoints' | 'allowedAttempts' | 'shuffleAnswers' | 'studentNotice' | 'extensionLink'> & { defaultLanguage?: string }): string {
  const sum = totalOf(questionPoints(quiz, options));
  const total = sum.toFixed(Number.isInteger(sum * 10) ? 1 : 2);
  const description = (includeNotice(quiz, options.studentNotice) ? studentNoticeHtml(quiz, options.extensionLink || undefined) : '') +
    (quiz.description.trim() ? `<p>${escapeHtml(quiz.description.trim())}</p>` : '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<quiz identifier="${identifier}" xmlns="http://canvas.instructure.com/xsd/cccv1p0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://canvas.instructure.com/xsd/cccv1p0 https://canvas.instructure.com/xsd/cccv1p0.xsd">
  <title>${escapeXml(quiz.title)}</title>
  <description>${escapeXml(description)}</description>
  <shuffle_answers>${options.shuffleAnswers}</shuffle_answers>
  <scoring_policy>keep_highest</scoring_policy>
  <hide_results></hide_results>
  <quiz_type>assignment</quiz_type>
  <points_possible>${total}</points_possible>
  <show_correct_answers>true</show_correct_answers>
  <anonymous_submissions>false</anonymous_submissions>
  <could_be_locked>false</could_be_locked>
  <allowed_attempts>${options.allowedAttempts}</allowed_attempts>
  <one_question_at_a_time>false</one_question_at_a_time>
  <cant_go_back>false</cant_go_back>
  <available>false</available>
  <one_time_results>false</one_time_results>
  <show_correct_answers_last_attempt>false</show_correct_answers_last_attempt>
  <only_visible_to_overrides>false</only_visible_to_overrides>
  <module_locked>false</module_locked>
  <assignment identifier="${identifier}_assignment">
    <title>${escapeXml(quiz.title)}</title>
    <due_at/>
    <lock_at/>
    <unlock_at/>
    <module_locked>false</module_locked>
    <workflow_state>unpublished</workflow_state>
    <quiz_identifierref>${identifier}</quiz_identifierref>
    <points_possible>${total}</points_possible>
    <grading_type>points</grading_type>
    <submission_types>online_quiz</submission_types>
  </assignment>
</quiz>`;
}

/** The zip's bytes. `name` becomes the quiz identifier. */
export async function buildQtiZip(quiz: Quiz, name: string, options: ExportOptions): Promise<Uint8Array> {
  const identifier = toIdentifier(name);
  const packaged = packageImages(quiz, options.images ?? []);
  const allImages = [...packaged.values()].flat();

  const zip = new JSZip();
  zip.file('imsmanifest.xml', buildManifestXML(allImages));
  zip.file('assessment.xml', buildAssessmentXML(quiz, identifier, options, packaged));
  // The quiz as this app keeps it, so the zip can be opened here again to go on working. It rides in
  // a comment of the meta file: Canvas ignores comments, and it adds no file of its own to the course.
  const project: ProjectData = {
    format: PROJECT_FORMAT,
    version: 1,
    name,
    quiz: JSON.parse(quizToJson(quiz)) as unknown,
    images: allImages.map(p => ({ path: p.zipPath, questionKey: p.image.questionKey, name: p.image.name, type: p.image.type, alt: p.image.alt })),
    setup: options.setup,
  };
  zip.file(META_PATH, withProject(buildMetaXML(quiz, identifier, options), project));
  for (const p of allImages) {
    zip.file(p.zipPath, new Uint8Array(await p.image.data.arrayBuffer()));
  }
  return zip.generateAsync({ type: 'uint8array' });
}

/** Images whose question no longer exists in the quiz (its text changed). */
export function unattachedImages(quiz: Quiz | null, images: QuizImage[]): QuizImage[] {
  const keys = new Set((quiz?.questions ?? []).map(questionKey));
  return images.filter(image => !keys.has(image.questionKey));
}

// ---- the zip as a project: opened again to go on working ----

const PROJECT_FORMAT = 'qtiquiz-project';
const PROJECT_MARK = 'qtiquiz-project:';

interface ProjectData {
  format: string;
  version: number;
  name: string;
  quiz: unknown;
  images: { path: string; questionKey: string; name: string; type: string; alt: string }[];
  setup?: unknown;
}

export interface OpenedProject {
  quiz: Quiz;
  name: string;
  images: { questionKey: string; name: string; type: string; alt: string; data: Blob }[];
  /** The quiz's setup as it was saved, unchecked. */
  setup: unknown;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(text: string): string {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/** Puts the project in a comment right after the XML declaration (base64, so no "--" can end it early). */
function withProject(xml: string, project: ProjectData): string {
  const comment = `<!-- ${PROJECT_MARK}${toBase64(JSON.stringify(project))} -->`;
  return xml.replace(/^(<\?xml[^>]*\?>)/, `$1\n${comment}`);
}

/** Reads a zip this app downloaded back into a quiz, with its images. */
export async function openProjectZip(bytes: Uint8Array | ArrayBuffer | Blob): Promise<OpenedProject> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('That file is not a zip.');
  }
  // Zips from earlier versions kept it at the top of the zip.
  const meta = await (zip.file(META_PATH) ?? zip.file('assessment_meta.xml'))?.async('string');
  const found = meta?.match(new RegExp(`<!-- ${PROJECT_MARK}([A-Za-z0-9+/=]+) -->`));
  if (!found) {
    throw new Error('This zip was not made by QTIQuiz Creator (or by an older version of it), so it cannot be opened here.');
  }
  let project: ProjectData;
  try {
    project = JSON.parse(fromBase64(found[1]!)) as ProjectData;
  } catch {
    throw new Error('The quiz in this zip could not be read.');
  }
  const { quiz, problems } = validateQuiz(project.quiz);
  if (project.format !== PROJECT_FORMAT || !quiz) {
    throw new Error(problems[0] ?? 'The quiz in this zip could not be read.');
  }
  const images: OpenedProject['images'] = [];
  for (const image of Array.isArray(project.images) ? project.images : []) {
    const file = zip.file(image.path);
    if (file) {
      images.push({ questionKey: image.questionKey, name: image.name, type: image.type, alt: image.alt, data: new Blob([await file.async('uint8array') as Uint8Array<ArrayBuffer>], { type: image.type }) });
    }
  }
  return { quiz, name: typeof project.name === 'string' ? project.name : quiz.title, images, setup: project.setup ?? null };
}
