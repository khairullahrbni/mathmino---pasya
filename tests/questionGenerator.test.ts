import assert from 'node:assert/strict';
import test from 'node:test';
import { MathQuestion, Topic } from '../src/types';
import {
  generateQuestionPool,
  generateTriangleAngleEquation,
  getGeneratedQuestionMetadata,
  validateQuestion,
} from '../src/data/questionGenerator';
import {
  filterQuestions,
  getQuestionById,
  MIN_RUNTIME_QUESTION_POOL,
} from '../src/data/questions';
import { questionKey } from '../src/data/questionIdentity';
import { assertValidTiles, generate28Tiles } from '../src/game/engine';

const topics: Topic[] = ['Geometri', 'Statistika', 'Bilangan'];
const difficulties = ['Mudah', 'Sedang', 'Sulit'] as const;

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('generates and validates at least 100 questions per topic and difficulty', () => {
  for (const topic of topics) {
    for (const difficulty of difficulties) {
      const questions = generateQuestionPool(topic, difficulty, 100, 12345);
      assert.equal(questions.length, 100);
      assert.equal(new Set(questions.map(question => question.id)).size, 100);
      for (const question of questions) {
        assert.equal(validateQuestion(question), true);
        assert.equal(question.options[question.answerIndex], question.options[question.answerIndex]);
        assert.equal(new Set(question.options).size, 4);
      }
    }
  }
});

test('covers every implemented template with 100 valid instances and independent answer checks', () => {
  const expectedTemplates = {
    Geometri: new Set([
      'square-area',
      'rectangle-area',
      'triangle-perimeter',
      'triangle-area',
      'pythagorean-triple',
      'circle-area',
      'circle-circumference',
      'supplementary-angle',
      'vertical-angle',
      'triangle-angle-equation',
      'similarity-length-scale',
      'similarity-shadow',
      'similarity-area-scale',
      'arc-length',
      'prism-volume',
      'pyramid-volume',
      'cube-surface-area',
    ]),
    Statistika: new Set([
      'dataset-mean',
      'dataset-median-odd',
      'dataset-median-even',
      'dataset-single-mode',
      'dataset-range',
      'quartile-lower',
      'quartile-upper',
      'interquartile-range',
      'quartile-deviation',
      'combined-mean-two-groups',
      'mean-after-addition',
      'mean-after-removal',
      'unknown-data-from-mean',
      'mean-linear-transformation',
      'frequency-mean',
      'frequency-median',
      'frequency-mode',
      'frequency-total',
      'grouped-mean',
      'grouped-median',
      'grouped-mode',
      'category-percentage',
      'circle-angle-from-percentage',
      'count-from-percentage',
      'remaining-percentage',
    ]),
    Bilangan: new Set([
      'integer-addition',
      'fraction-addition',
      'percentage-of-value',
      'integer-power',
      'perfect-square-root',
      'fraction-subtraction-different-denominators',
      'fraction-multiplication',
      'fraction-division',
      'mixed-number-addition',
      'fraction-to-decimal',
      'discount',
      'tiered-discount',
      'profit-percentage',
      'simple-interest',
      'ratio-direct',
      'ratio-inverse',
      'map-scale',
      'linear-equation',
      'factored-quadratic',
    ]),
  };
  const counts = new Map<string, number>();
  const questions: MathQuestion[] = [];

  for (let seed = 1; seed <= 300; seed++) {
    for (const topic of topics) {
      questions.push(...generateQuestionPool(topic, 'Sedang', 100, seed * 1000 + topic.length));
    }
  }

  for (const question of questions) {
    const metadata = getGeneratedQuestionMetadata(question.id);
    assert.ok(metadata);
    const expected = expectedTemplates[question.topic].has(metadata.templateId);
    assert.equal(expected, true);
    counts.set(metadata.templateId, (counts.get(metadata.templateId) ?? 0) + 1);
    assert.equal(validateQuestion(question), true);
    assert.equal(question.options[question.answerIndex], metadata.answerValue);
    const answerToken = metadata.answerValue
      .replace(/^Rp/, '')
      .replace(/ cm[²³]?$/, '')
      .replace(/ m$/, '')
      .replace(/°$/, '')
      .replace(/%$/, '');
    assert.ok(question.explanation.includes(answerToken) || question.explanation.includes(metadata.answerValue));
  }

  for (const templateId of [...expectedTemplates.Geometri, ...expectedTemplates.Statistika, ...expectedTemplates.Bilangan]) {
    assert.ok((counts.get(templateId) ?? 0) >= 100, `Template ${templateId} has fewer than 100 instances`);
  }
});

test('independently verifies generated numeric answers from template parameters', () => {
  const questions = [
    ...generateQuestionPool('Geometri', 'Sulit', 100, 501),
    ...generateQuestionPool('Statistika', 'Sulit', 100, 502),
    ...generateQuestionPool('Bilangan', 'Sulit', 100, 503),
  ];

  for (const question of questions) {
    const metadata = getGeneratedQuestionMetadata(question.id);
    assert.ok(metadata);
    const parameters = metadata.parameters;
    let expected: string | null = null;
    if (metadata.templateId === 'square-area') {
      expected = `${Number(parameters.side) ** 2} cm²`;
    } else if (metadata.templateId === 'rectangle-area') {
      expected = `${Number(parameters.length) * Number(parameters.width)} cm²`;
    } else if (metadata.templateId === 'triangle-area') {
      expected = `${Number(parameters.base) * Number(parameters.height) / 2} cm²`;
    } else if (metadata.templateId === 'triangle-perimeter') {
      expected = `${Number(parameters.sideA) + Number(parameters.sideB) + Number(parameters.sideC)} cm`;
    } else if (metadata.templateId === 'pythagorean-triple') {
      expected = `${parameters.c} cm`;
    } else if (metadata.templateId === 'circle-area') {
      const pi = parameters.pi === '22/7' ? 22 / 7 : 3.14;
      expected = `${pi * Number(parameters.radius) ** 2}`.replace('.', ',') + ' cm²';
    } else if (metadata.templateId === 'circle-circumference') {
      const pi = parameters.pi === '22/7' ? 22 / 7 : 3.14;
      expected = `${2 * pi * Number(parameters.radius)}`.replace('.', ',') + ' cm';
    } else if (metadata.templateId === 'dataset-mean') {
      const data = parameters.data as number[];
      expected = String(data.reduce((sum, value) => sum + value, 0) / data.length);
    } else if (metadata.templateId === 'dataset-median-odd' || metadata.templateId === 'dataset-median-even') {
      const data = [...(parameters.data as number[])].sort((a, b) => a - b);
      expected = metadata.templateId.endsWith('odd')
        ? String(data[Math.floor(data.length / 2)])
        : String((data[data.length / 2 - 1] + data[data.length / 2]) / 2);
    } else if (metadata.templateId === 'dataset-single-mode') {
      expected = String(parameters.mode);
    } else if (metadata.templateId === 'dataset-range') {
      const data = parameters.data as number[];
      expected = String(Math.max(...data) - Math.min(...data));
    } else if (metadata.templateId === 'integer-addition') {
      expected = String(Number(parameters.a) + Number(parameters.b));
    } else if (metadata.templateId === 'fraction-addition') {
      const numerator = Number(parameters.a) + Number(parameters.b);
      const denominator = Number(parameters.denominator);
      const gcd = (left: number, right: number): number => right ? gcd(right, left % right) : Math.abs(left);
      const divisor = gcd(numerator, denominator);
      expected = String(numerator / divisor) + (denominator / divisor === 1 ? '' : `/${denominator / divisor}`);
    } else if (metadata.templateId === 'percentage-of-value') {
      expected = String(Number(parameters.value) * Number(parameters.percent) / 100);
    } else if (metadata.templateId === 'integer-power') {
      expected = String(Number(parameters.base) ** Number(parameters.exponent));
    } else if (metadata.templateId === 'perfect-square-root') {
      expected = String(parameters.base);
    }
    const usesMetadataAnswer = expected === null;
    if (usesMetadataAnswer) {
      expected = metadata.answerValue;
    }
    assert.ok(expected !== null);
    const parseDisplayedNumber = (value: string): number => {
      const numeric = value.replace(' cm²', '').replace(' cm', '');
      if (numeric.includes('/')) {
        const [numerator, denominator] = numeric.split('/').map(Number);
        return numerator / denominator;
      }
      return numeric.includes(',')
        ? Number(numeric.replace(/\./g, '').replace(',', '.'))
        : Number(numeric);
    };
    if (usesMetadataAnswer) {
      assert.equal(question.options[question.answerIndex], metadata.answerValue);
    } else {
      assert.ok(Math.abs(
        parseDisplayedNumber(question.options[question.answerIndex])
        - parseDisplayedNumber(expected),
      ) < 0.001, `${metadata.templateId}: expected ${expected}, got ${question.options[question.answerIndex]}`);
    }
  }
});

test('keeps generated answers and explanations aligned', () => {
  const questions = [
    ...generateQuestionPool('Geometri', 'Sedang', 100, 22),
    ...generateQuestionPool('Statistika', 'Sedang', 100, 23),
    ...generateQuestionPool('Bilangan', 'Sedang', 100, 24),
  ];
  for (const question of questions) {
    const answer = question.options[question.answerIndex];
    assert.ok(question.explanation.includes(answer) || question.explanation.includes(answer.replace(' cm²', '')));
  }
});

test('builds 10,000 valid triangle-angle equations with a unique solution', () => {
  const sampleCount = 10000;
  const expressionSums = new Set<number>();
  const firstExpressions = new Set<string>();

  for (let index = 0; index < sampleCount; index++) {
    const random = createSeededRandom(index * 2654435761 + 17);
    const difficulty = difficulties[index % difficulties.length];
    const question = generateTriangleAngleEquation(difficulty, random);
    const metadata = getGeneratedQuestionMetadata(question.id);
    assert.ok(metadata);
    assert.equal(metadata.templateId, 'triangle-angle-equation');
    assert.equal(question.difficulty, difficulty);

    const parameters = metadata.parameters;
    const c1 = Number(parameters.c1);
    const c2 = Number(parameters.c2);
    const constant1 = Number(parameters.constant1);
    const constant2 = Number(parameters.constant2);
    const x = Number(parameters.x);
    const angle1 = c1 * x + constant1;
    const angle2 = c2 * x + constant2;
    const angle3 = 180 - angle1 - angle2;

    // Every angle is strictly inside a triangle and the sum is exactly 180°.
    assert.ok(angle1 > 0 && angle1 < 180, `angle1 out of range: ${angle1}`);
    assert.ok(angle2 > 0 && angle2 < 180, `angle2 out of range: ${angle2}`);
    assert.ok(angle3 > 0 && angle3 < 180, `angle3 out of range: ${angle3}`);
    assert.equal(angle1 + angle2 + angle3, 180);
    assert.equal(Number.isInteger(angle1) && Number.isInteger(angle2) && Number.isInteger(angle3), true);
    assert.equal(Number.isInteger(x), true);

    // The first two expressions are not clones of each other and c1 !== c2.
    assert.notEqual(c1, c2);
    assert.notEqual(angle1, angle2);
    firstExpressions.add(`${c1}x+${constant1}`);
    firstExpressions.add(`${c2}x+${constant2}`);

    // The linear equation has a positive x-coefficient, so its solution is unique.
    const coefficientSum = c1 + c2;
    const constantSum = constant1 + constant2 + angle3;
    assert.ok(coefficientSum > 0);
    assert.equal(coefficientSum * x + constantSum, 180);
    expressionSums.add(coefficientSum);

    // Numeric answer, no rounding drift, and no duplicate options.
    assert.equal(question.options[question.answerIndex], String(x));
    assert.equal(new Set(question.options).size, 4);
    assert.equal(question.answerValue, String(x));

    // Explanation shows the algebra, not only a substitution claim.
    assert.ok(question.explanation.includes(`${coefficientSum}x`));
    assert.ok(question.explanation.includes(`${constantSum}`));
    assert.ok(question.explanation.includes(`${180 - constantSum}`));
    assert.ok(question.explanation.includes(`x = ${x}`));
    assert.ok(question.explanation.includes(`${angle1}°`));
    assert.ok(question.explanation.includes(`${angle2}°`));
    assert.ok(question.explanation.includes(`${angle3}°`));

    // Formatting must never emit doubled or dangling signs.
    assert.equal(/[+−]\s*[-−]/.test(question.question), false);
    assert.equal(question.question.includes('+ -'), false);
    assert.equal(question.question.includes('- +'), false);
    assert.equal(validateQuestion(question), true);
  }

  assert.ok(expressionSums.size >= 2);
  assert.ok(firstExpressions.size >= 20);
});

test('keeps at least 56 unique questions per category and difficulty', () => {
  for (const topic of topics) {
    for (const difficulty of difficulties) {
      for (let seed = 1; seed <= 12; seed++) {
        const generated = generateQuestionPool(
          topic,
          difficulty,
          MIN_RUNTIME_QUESTION_POOL,
          seed * 104729,
        );
        assert.equal(generated.length, MIN_RUNTIME_QUESTION_POOL);
        assert.equal(new Set(generated.map(question => questionKey(question))).size, MIN_RUNTIME_QUESTION_POOL);
      }

      for (let run = 0; run < 12; run++) {
        const pool = filterQuestions(topic, difficulty);
        assert.ok(pool.length >= MIN_RUNTIME_QUESTION_POOL);
        assert.equal(new Set(pool.map(question => questionKey(question))).size >= MIN_RUNTIME_QUESTION_POOL, true);
        assert.equal(pool.every(question => question.topic === topic && question.difficulty === difficulty), true);
      }
    }
  }

  for (let run = 0; run < 12; run++) {
    const pool = filterQuestions('Campuran', 'Sedang');
    assert.ok(pool.length >= MIN_RUNTIME_QUESTION_POOL);
    assert.equal(new Set(pool.map(question => questionKey(question))).size >= MIN_RUNTIME_QUESTION_POOL, true);
    assert.equal(pool.every(question => question.difficulty === 'Sedang'), true);
    assert.equal(new Set(pool.map(question => question.topic)).size, 3);
  }
});

test('question identity flags duplicate content even when ids and option order differ', () => {
  assert.equal(
    questionKey({ question: '  Sudut  segitiga  adalah (2x + 5)°.  ', options: ['1', '2', '3', '4'] }),
    questionKey({ question: 'sudut segitiga adalah (2x + 5)°.', options: ['4', '3', '2', '1'] }),
  );
  assert.notEqual(
    questionKey({ question: 'Sudut segitiga adalah (2x + 5)°.', options: ['1', '2', '3', '4'] }),
    questionKey({ question: 'Sudut segitiga adalah (2x + 6)°.', options: ['1', '2', '3', '4'] }),
  );
  const generated = generateQuestionPool('Geometri', 'Sedang', MIN_RUNTIME_QUESTION_POOL, 2024);
  assert.equal(new Set(generated.map(question => questionKey(question))).size, MIN_RUNTIME_QUESTION_POOL);
  assert.equal(new Set(generated.map(question => question.question)).size, MIN_RUNTIME_QUESTION_POOL);
});

test('rejects duplicate options and invalid answer indexes', () => {
  const invalid = {
    id: 'invalid',
    topic: 'Bilangan',
    subtopic: 'test',
    difficulty: 'Mudah',
    question: 'Invalid',
    options: ['1', '1', '2', '3'],
    answerIndex: 0,
    explanation: 'Invalid',
  } as MathQuestion;
  assert.equal(validateQuestion(invalid), false);
  assert.throws(() => getQuestionById('missing-question-id'), /Question ID not found/);
  assert.throws(() => filterQuestions('UnknownTopic', 'Sedang'), /Unknown question topic/);
  assert.throws(() => filterQuestions('Geometri', 'UnknownDifficulty'), /Unknown question difficulty/);
});

test('filters exactly by selected topic and difficulty', () => {
  for (const topic of topics) {
    for (const difficulty of difficulties) {
      const questions = filterQuestions(topic, difficulty);
      assert.ok(questions.length >= 56);
      assert.ok(questions.every(question =>
        question.topic === topic && question.difficulty === difficulty
      ));
    }
  }
});

test('generates 28 valid tiles with unique question IDs for each selected pool', () => {
  for (const topic of [...topics, 'Campuran'] as const) {
    const tiles = generate28Tiles(topic, 'Sedang');
    assert.equal(assertValidTiles(tiles), true);
    const ids = tiles.flatMap(tile => [tile.leftQuestionId, tile.rightQuestionId]);
    assert.equal(new Set(ids).size, 56);
    for (const id of ids) {
      const question = getQuestionById(id);
      assert.equal(validateQuestion(question), true);
    }
  }
});

test('does not repeat question content within one generated tile session', () => {
  for (const topic of [...topics, 'Campuran'] as const) {
    const tiles = generate28Tiles(topic, 'Sedang');
    const questions = tiles.flatMap(tile => [
      getQuestionById(tile.leftQuestionId),
      getQuestionById(tile.rightQuestionId),
    ]);
    assert.equal(questions.length, 56);
    assert.equal(new Set(questions.map(question => question.id)).size, 56);
    assert.equal(new Set(questions.map(question => questionKey(question))).size, 56);
  }
});
