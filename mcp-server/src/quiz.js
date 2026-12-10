// Quiz JSON handling shared by every tool: parsing, validation, HTML formatting and QTI export.
// The JSON format is the one the QTIQuiz Creator extension uses:
// { "title": "...", "description": "...",
//   "questions": [ { "question": "...", "options": [["text", "*" or "", "feedback"], ...] } ] }

import JSZip from 'jszip';

export const QUIZ_FORMAT = `{
  "title": "Quiz title",
  "description": "Short description shown to students",
  "questions": [
    {
      "question": "Question text. Code goes in fenced blocks, e.g. \\n\`\`\`python\\nprint(1)\\n\`\`\`",
      "options": [
        ["Option text", "*", "Feedback: why this is correct"],
        ["Option text", "", "Feedback: why this is wrong"]
      ]
    }
  ]
}
Each option is [text, marker, feedback]. Mark exactly one option per question with "*"; the others use "".`;

// Accepts an object, or a string that may be wrapped in ```json fences or surrounded by chat text.
export function parseQuizJSON(input) {
  if (input && typeof input === 'object') {
    return structuredClone(input);
  }
  let text = String(input ?? '').trim();
  const fenced = text.match(/^```[\w-]*\s*\n([\s\S]*?)\n?```\s*$/);
  if (fenced) {
    text = fenced[1].trim();
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (_) {
        // report the original error below
      }
    }
    throw new Error(`Invalid JSON: ${error.message}`);
  }
}

// Returns { quiz, problems }. `quiz` is a normalized copy, usable only when `problems` is empty.
export function validateQuiz(input) {
  const problems = [];
  let quiz;
  try {
    quiz = parseQuizJSON(input);
  } catch (error) {
    return { quiz: null, problems: [error.message] };
  }
  if (!quiz || typeof quiz !== 'object' || Array.isArray(quiz)) {
    return { quiz: null, problems: ['The quiz must be an object with "title", "description" and "questions".'] };
  }
  if (typeof quiz.title !== 'string' || !quiz.title.trim()) {
    problems.push('"title" is missing or empty.');
  }
  if (quiz.description == null) {
    quiz.description = '';
  } else if (typeof quiz.description !== 'string') {
    problems.push('"description" must be text.');
  }
  if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    problems.push('"questions" must be a non-empty list.');
    return { quiz, problems };
  }

  quiz.questions.forEach((question, qi) => {
    const label = `Question ${qi + 1}`;
    if (!question || typeof question.question !== 'string' || !question.question.trim()) {
      problems.push(`${label}: "question" text is missing.`);
      return;
    }
    if (!Array.isArray(question.options) || question.options.length < 2) {
      problems.push(`${label}: needs at least 2 options.`);
      return;
    }
    let correctCount = 0;
    const seen = new Set();
    question.options.forEach((option, oi) => {
      if (!Array.isArray(option) || typeof option[0] !== 'string' || !option[0].trim()) {
        problems.push(`${label}, option ${oi + 1}: must be ["text", "*" or "", "feedback"].`);
        return;
      }
      const key = option[0].trim().toLowerCase();
      if (seen.has(key)) {
        problems.push(`${label}, option ${oi + 1}: duplicates another option ("${option[0].trim()}").`);
      }
      seen.add(key);
      option[1] = typeof option[1] === 'string' ? option[1].trim() : '';
      if (option[1] === '*') {
        correctCount++;
      } else if (option[1] !== '') {
        problems.push(`${label}, option ${oi + 1}: second item must be "*" or "".`);
      }
      option[2] = typeof option[2] === 'string' ? option[2] : '';
    });
    if (correctCount !== 1) {
      problems.push(`${label}: must have exactly 1 correct option marked "*" (found ${correctCount}).`);
    }
  });
  return { quiz, problems };
}

export function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Plain text becomes escaped HTML paragraphs; ```lang fences become <pre><code>.
export function formatRichText(text) {
  const plain = segment => {
    const trimmed = segment.trim();
    return trimmed ? `<p>${escapeHtml(trimmed).replace(/\r?\n/g, '<br>')}</p>` : '';
  };
  const fence = /```([\w+#.-]*)[^\S\r\n]*\r?\n?([\s\S]*?)```/g;
  let html = '';
  let last = 0;
  let match;
  while ((match = fence.exec(text)) !== null) {
    html += plain(text.slice(last, match.index));
    const language = escapeHtml(match[1] || 'text');
    const code = escapeHtml(match[2].replace(/\r?\n$/, ''));
    html += `<pre><code class="language-${language}">${code}</code></pre>`;
    last = fence.lastIndex;
  }
  html += plain(text.slice(last));
  return html;
}

export function shuffle(items, random = Math.random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Options in the order they will be shown, so the correct answer is not always where the AI put it.
export function arrangeOptions(question, { keepOrder = false, random } = {}) {
  const options = keepOrder ? question.options.slice() : shuffle(question.options, random);
  return options.map(option => ({ text: option[0], correct: option[1] === '*', feedback: option[2] }));
}

// QTI identifiers: letters, digits, underscore and hyphen only.
export function toIdentifier(name) {
  const id = String(name).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return /^[A-Za-z_]/.test(id) ? id : `quiz_${id || 'export'}`;
}

export function toFileName(name) {
  return String(name).replace(/[\\/:*?"<>|~\x00-\x1f]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '') || 'quiz';
}

const cdata = html => `<mattext texttype="text/html"><![CDATA[${html}]]></mattext>`;
const pad = n => String(n).padStart(2, '0');

export function buildAssessmentXML(quiz, identifier, { pointsPerQuestion = 1, allowedAttempts = 1, keepOrder = false, random } = {}) {
  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/ims_qtiasiv1p2 http://www.imsglobal.org/xsd/ims_qtiasiv1p2p1.xsd">
  <assessment ident="assessment" title="${escapeXml(quiz.title)}">
    <qtimetadata>
      <qtimetadatafield>
        <fieldlabel>cc_maxattempts</fieldlabel>
        <fieldentry>${allowedAttempts}</fieldentry>
      </qtimetadatafield>
    </qtimetadata>
    <section ident="root_section">`;

  quiz.questions.forEach((question, index) => {
    const questionId = `${identifier}_qno_${pad(index + 1)}`;
    const options = arrangeOptions(question, { keepOrder, random })
      .map((option, i) => ({ ...option, id: `${questionId}_choice_${pad(i + 1)}` }));
    const correct = options.find(option => option.correct);
    const withFeedback = options.filter(option => option.feedback.trim());

    const choices = options.map(option => `
              <response_label ident="${option.id}">
                <material>
                  ${cdata(formatRichText(option.text))}
                </material>
              </response_label>`).join('\n');

    const feedbackConditions = withFeedback.map(option => `
          <respcondition continue="Yes">
            <conditionvar>
              <varequal respident="response1">${option.id}</varequal>
            </conditionvar>
            <displayfeedback feedbacktype="Response" linkrefid="${option.id}_fb"/>
          </respcondition>`).join('\n');

    const feedbacks = withFeedback.map(option => `
        <itemfeedback ident="${option.id}_fb">
          <flow_mat>
            <material>
              ${cdata(formatRichText(option.feedback))}
            </material>
          </flow_mat>
        </itemfeedback>`).join('\n');

    xml += `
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
              <fieldentry>${options.map(option => option.id).join(',')}</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>assessment_question_identifierref</fieldlabel>
              <fieldentry>${questionId}_assessment_question_identifierref</fieldentry>
            </qtimetadatafield>
          </qtimetadata>
        </itemmetadata>
        <presentation>
          <material>
            ${cdata(formatRichText(question.question))}
          </material>
          <response_lid ident="response1" rcardinality="Single">
            <render_choice>
              ${choices}
            </render_choice>
          </response_lid>
        </presentation>
        <resprocessing>
          <outcomes>
            <decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/>
          </outcomes>
          ${feedbackConditions}
          <respcondition continue="No">
            <conditionvar>
              <varequal respident="response1">${correct.id}</varequal>
            </conditionvar>
            <setvar action="Set" varname="SCORE">100</setvar>
          </respcondition>
        </resprocessing>
        ${feedbacks}
      </item>`;
  });

  xml += `
    </section>
  </assessment>
</questestinterop>`;
  return xml;
}

export function buildManifestXML() {
  const today = new Date().toISOString().split('T')[0];
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="assessment" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1" xmlns:lom="http://ltsc.ieee.org/xsd/imsccv1p1/LOM/resource" xmlns:imsmd="http://www.imsglobal.org/xsd/imsmd_v1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1 http://www.imsglobal.org/xsd/imscp_v1p1.xsd http://ltsc.ieee.org/xsd/imsccv1p1/LOM/resource http://www.imsglobal.org/profile/cc/ccv1p1/LOM/ccv1p1_lomresource_v1p0.xsd http://www.imsglobal.org/xsd/imsmd_v1p2 http://www.imsglobal.org/xsd/imsmd_v1p2p2.xsd">
  <metadata>
    <schema>IMS Content</schema>
    <schemaversion>1.1.3</schemaversion>
    <imsmd:lom>
      <imsmd:general>
        <imsmd:title>
          <imsmd:string>QTI assessment generated by QTIQuiz Creator</imsmd:string>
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
    </resource>
  </resources>
</manifest>`;
}

export function buildMetaXML(quiz, identifier, { pointsPerQuestion = 1, allowedAttempts = 1, shuffleAnswers = false } = {}) {
  const total = (quiz.questions.length * pointsPerQuestion).toFixed(1);
  const description = quiz.description.trim() ? `<p>${escapeHtml(quiz.description.trim())}</p>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<quiz identifier="${identifier}" xmlns="http://canvas.instructure.com/xsd/cccv1p0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://canvas.instructure.com/xsd/cccv1p0 https://canvas.instructure.com/xsd/cccv1p0.xsd">
  <title>${escapeXml(quiz.title)}</title>
  <description>${escapeXml(description)}</description>
  <shuffle_answers>${shuffleAnswers}</shuffle_answers>
  <scoring_policy>keep_highest</scoring_policy>
  <hide_results></hide_results>
  <quiz_type>assignment</quiz_type>
  <points_possible>${total}</points_possible>
  <show_correct_answers>true</show_correct_answers>
  <anonymous_submissions>false</anonymous_submissions>
  <could_be_locked>false</could_be_locked>
  <allowed_attempts>${allowedAttempts}</allowed_attempts>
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

// Returns a Buffer holding the zip Canvas imports as "QTI .zip file".
export async function buildQtiZip(quiz, name, options = {}) {
  const identifier = toIdentifier(name);
  const zip = new JSZip();
  zip.file('assessment.xml', buildAssessmentXML(quiz, identifier, options));
  zip.file('imsmanifest.xml', buildManifestXML());
  zip.file('assessment_meta.xml', buildMetaXML(quiz, identifier, options));
  return zip.generateAsync({ type: 'nodebuffer' });
}

export function summarizeQuiz(quiz) {
  const lines = [`"${quiz.title}": ${quiz.questions.length} question(s)`];
  quiz.questions.forEach((question, i) => {
    const firstLine = question.question.split('\n')[0].slice(0, 90);
    lines.push(`${i + 1}. ${firstLine} (${question.options.length} options)`);
  });
  return lines.join('\n');
}
