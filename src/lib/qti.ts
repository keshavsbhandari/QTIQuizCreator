// Builds the QTI 1.2 package Canvas imports under Settings → Import Course Content → "QTI .zip file".
// Images go in web_resources/ and are referenced through $IMS-CC-FILEBASE$, the way Canvas's own
// quiz export does; Canvas copies them into the course's Files on import.

import JSZip from 'jszip';
import { escapeHtml, escapeXml } from './html';
import { questionKey } from './quiz';
import { formatRichText } from './richtext';
import type { Quiz, QuizImage, QuizQuestion, RenderCode } from './types';

export interface ExportOptions {
  renderCode: RenderCode;
  defaultLanguage: string;
  pointsPerQuestion: number;
  /** -1 for unlimited. */
  allowedAttempts: number;
  /** Let Canvas reshuffle answers for each student. */
  shuffleAnswers: boolean;
  images?: QuizImage[];
  random?: () => number;
}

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
): string {
  const pictures = images
    // Centered under the question: Canvas keeps inline text-align, and the image stays inline so it follows it.
    .map(img => `<p style="text-align:center;"><img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" style="max-width:100%;height:auto;"></p>`)
    .join('');
  return formatRichText(question.question, renderCode, defaultLanguage) + pictures;
}

const cdata = (html: string) => `<mattext texttype="text/html"><![CDATA[${html.replace(/]]>/g, ']]]]><![CDATA[>')}]]></mattext>`;

export function buildAssessmentXML(quiz: Quiz, identifier: string, options: ExportOptions, packaged = new Map<number, PackagedImage[]>()): string {
  const { renderCode, defaultLanguage, pointsPerQuestion, allowedAttempts, random } = options;
  const rich = (text: string) => formatRichText(text, renderCode, defaultLanguage);

  const items = quiz.questions.map((question, index) => {
    const questionId = `${identifier}_qno_${pad(index + 1)}`;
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
              <fieldentry>${pointsPerQuestion}</fieldentry>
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
            ${cdata(renderQuestionHtml(question, renderCode, defaultLanguage, images))}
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
  <assessment ident="assessment" title="${escapeXml(quiz.title)}">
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
    <resource identifier="assessment_dependency" type="associatedcontent/imscc_xmlv1p1/learning-application-resource" href="assessment_meta.xml">
      <file href="assessment_meta.xml"/>
    </resource>${imageResources}
  </resources>
</manifest>`;
}

export function buildMetaXML(quiz: Quiz, identifier: string, options: Pick<ExportOptions, 'pointsPerQuestion' | 'allowedAttempts' | 'shuffleAnswers'> & { defaultLanguage?: string }): string {
  const total = (quiz.questions.length * options.pointsPerQuestion).toFixed(1);
  const description = quiz.description.trim() ? `<p>${escapeHtml(quiz.description.trim())}</p>` : '';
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
  zip.file('assessment_meta.xml', buildMetaXML(quiz, identifier, options));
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
