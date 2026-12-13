import type { Interactive } from './widgets/spec';

/** One answer choice: [text, "*" if correct else "", feedback]. */
export type OptionTuple = [text: string, marker: string, feedback: string];

/** An image the chat was asked to add to a question (see the Images guide); not exported. */
export interface ImageRequest {
  type: 'diagram' | 'picture';
  /** What it should show, in a sentence. */
  shows: string;
}

export interface QuizQuestion {
  question: string;
  /** None for an open-ended question, answered in writing and graded by hand. */
  options: OptionTuple[];
  /** An open-ended question's model answer (or the points a full answer makes); students see it after they submit. */
  answer?: string;
  image?: ImageRequest;
  /** A part students explore (sliders, data, code, a page), drawn by the extension on Canvas. */
  interactive?: Interactive;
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
