import '../options/style.css';
import './panel.css';
import { INCOMING_KEY, PANEL_KEY, type IncomingQuiz, type PanelQuiz } from '@/lib/chat-quiz';
import { createCodeRenderer } from '@/lib/code-html';
import { validateQuiz } from '@/lib/quiz';
import { loadSettings, onSettingsChanged, saveSettings, type Settings } from '@/lib/storage';
import type { Quiz } from '@/lib/types';
import { $, applyPageTheme, downloadQuizZip, exportSummary, questionCard, renderStatusBox, setupCodeThemeSelect, toast } from '@/lib/ui';

// The side panel: a quiz sent from a ChatGPT or Claude reply, rendered and ready to export.

applyPageTheme();

let settings: Settings;
let current: PanelQuiz | null = null;
let quiz: Quiz | null = null;

function renderer() {
  return createCodeRenderer({ themeId: settings.codeTheme, lineNumbers: settings.lineNumbers, fontSize: settings.fontSize });
}

function exportName(): string {
  return $<HTMLInputElement>('quizName').value.trim() || quiz?.title || 'quiz';
}

function render() {
  $('empty').hidden = !!current;
  $('loaded').hidden = !current;
  if (!current) {
    return;
  }
  const result = validateQuiz(current.json);
  quiz = result.quiz;
  $('source').textContent = current.site ? `From ${current.site}` : '';
  renderStatusBox($('status'), true, quiz, result.problems);
  $<HTMLButtonElement>('download').disabled = !quiz;
  $('exportNote').textContent = quiz ? exportSummary(quiz, exportName(), settings.pointsPerQuestion) : 'Fix the problems above to export, here or in the editor.';

  const list = $('questions');
  list.replaceChildren();
  if (quiz) {
    const render = renderer();
    quiz.questions.forEach((question, index) => list.append(questionCard(question, index, render, settings.defaultLanguage).item));
  }
}

function show(panel: PanelQuiz | undefined) {
  if (!panel || panel.at === current?.at) {
    return;
  }
  current = panel;
  $<HTMLInputElement>('quizName').value = '';
  render();
  window.scrollTo(0, 0);
}

function fillSettings() {
  $<HTMLSelectElement>('codeTheme').value = settings.codeTheme;
  $<HTMLInputElement>('lineNumbers').checked = settings.lineNumbers;
  $<HTMLInputElement>('pointsPerQuestion').value = String(settings.pointsPerQuestion);
  $<HTMLSelectElement>('allowedAttempts').value = String(settings.allowedAttempts);
  $<HTMLInputElement>('shuffleAnswers').checked = settings.shuffleAnswers;
}

function changeSettings(change: Partial<Settings>) {
  Object.assign(settings, change);
  void saveSettings(settings);
  render();
}

async function init() {
  settings = await loadSettings();
  setupCodeThemeSelect($('codeTheme'), settings.codeTheme);
  fillSettings();

  $('codeTheme').addEventListener('change', e => changeSettings({ codeTheme: (e.target as HTMLSelectElement).value }));
  $('lineNumbers').addEventListener('change', e => changeSettings({ lineNumbers: (e.target as HTMLInputElement).checked }));
  $('shuffleAnswers').addEventListener('change', e => changeSettings({ shuffleAnswers: (e.target as HTMLInputElement).checked }));
  $('allowedAttempts').addEventListener('change', e => changeSettings({ allowedAttempts: Number((e.target as HTMLSelectElement).value) }));
  const points = $<HTMLInputElement>('pointsPerQuestion');
  points.addEventListener('change', () => {
    const value = Number(points.value);
    changeSettings({ pointsPerQuestion: Number.isFinite(value) && value > 0 ? value : 1 });
    points.value = String(settings.pointsPerQuestion);
  });
  $('quizName').addEventListener('input', () => {
    if (quiz) {
      $('exportNote').textContent = exportSummary(quiz, exportName(), settings.pointsPerQuestion);
    }
  });

  // The full page can change the same settings; follow it.
  onSettingsChanged(next => {
    if (JSON.stringify(next) !== JSON.stringify(settings)) {
      settings = next;
      fillSettings();
      render();
    }
  });

  $('download').addEventListener('click', async () => {
    if (!quiz) {
      return;
    }
    const button = $<HTMLButtonElement>('download');
    button.disabled = true;
    try {
      await downloadQuizZip(quiz, exportName(), settings, renderer());
      toast('Zip downloaded. Import it in Canvas.');
    } catch (error) {
      toast(`Could not make the zip: ${(error as Error).message}`);
    } finally {
      button.disabled = !quiz;
    }
  });

  $('openEditor').addEventListener('click', async () => {
    if (!current) {
      return;
    }
    const incoming: IncomingQuiz = { json: current.json, at: Date.now() };
    await chrome.storage.local.set({ [INCOMING_KEY]: incoming });
    await chrome.runtime.openOptionsPage();
  });
  $('openFullPage').addEventListener('click', () => void chrome.runtime.openOptionsPage());

  show((await chrome.storage.session.get(PANEL_KEY))[PANEL_KEY] as PanelQuiz | undefined);
  chrome.storage.session.onChanged.addListener(changes => show(changes[PANEL_KEY]?.newValue as PanelQuiz | undefined));
  render();
  document.body.dataset.ready = 'true';
}

void init();
