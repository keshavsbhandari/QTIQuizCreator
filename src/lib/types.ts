/** One answer choice: [text, "*" if correct else "", feedback]. */
export type OptionTuple = [text: string, marker: string, feedback: string];

export interface QuizQuestion {
  question: string;
  options: OptionTuple[];
}

export interface Quiz {
  title: string;
  description: string;
  questions: QuizQuestion[];
}

/** An image the teacher attached to a question. Matched to its question by the question text. */
export interface QuizImage {
  id: string;
  questionKey: string;
  name: string;
  type: string;
  alt: string;
  data: Blob;
  addedAt: number;
  /** 'chat' for one the chat made; a new one from the chat replaces it. */
  source?: 'chat';
}

/** Turns a code block into Canvas-safe HTML (inline styles only). */
export type RenderCode = (code: string, language: string) => string;
