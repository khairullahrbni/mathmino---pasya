import type { MathQuestion } from '../types';

/**
 * Stable, content-based identity for a question. Generated questions can reuse
 * the same wording under a different id, so ids alone are not enough.
 */
export function normalizeQuestionText(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function questionKey(question: Pick<MathQuestion, 'question' | 'options'>) {
  const options = question.options
    .map(option => normalizeQuestionText(option))
    .sort()
    .join('\u0001');
  return `${normalizeQuestionText(question.question)}\u0000${options}`;
}

export function pickUnusedQuestion(
  questions: MathQuestion[],
  usedKeys: ReadonlySet<string>,
  randomIndex: (length: number) => number,
): MathQuestion | null {
  const unused = questions.filter(question => !usedKeys.has(questionKey(question)));
  if (unused.length === 0) return null;
  return unused[randomIndex(unused.length)];
}
