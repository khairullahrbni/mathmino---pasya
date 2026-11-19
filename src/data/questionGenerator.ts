import { Difficulty, MathQuestion, Topic } from '../types';
import { questionKey } from './questionIdentity';

export type QuestionGeneratorType = 'parametric' | 'dataset' | 'fixed';

export interface GeneratedQuestion extends MathQuestion {
  generatorType: QuestionGeneratorType;
  templateId: string;
  parameters: Record<string, number | string | number[]>;
  answerValue: string;
}

type Random = () => number;

const DIFFICULTY_RANGES: Record<Difficulty, { min: number; max: number }> = {
  Mudah: { min: 2, max: 10 },
  Sedang: { min: 6, max: 18 },
  Sulit: { min: 10, max: 30 },
};

const generatedQuestions = new Map<string, GeneratedQuestion>();
let generatedId = 0;

function integer(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(random: Random, values: readonly T[]): T {
  return values[integer(random, 0, values.length - 1)];
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x || 1;
}

function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toLocaleString('id-ID', { maximumFractionDigits: 4 });
}

function fraction(numerator: number, denominator: number): string {
  const divisor = gcd(numerator, denominator);
  const n = numerator / divisor;
  const d = denominator / divisor;
  return d === 1 ? String(n) : `${n}/${d}`;
}

function shuffle<T>(values: T[], random: Random): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function createOptions(
  answer: string,
  distractors: string[],
  random: Random,
): { options: [string, string, string, string]; answerIndex: number } {
  const unique = [...new Set(distractors.filter(option => option !== answer))];
  const numericAnswer = /^([^0-9-]*)(-?\d+(?:[.,]\d+)?)(.*)$/.exec(answer);
  if (numericAnswer) {
    const prefix = numericAnswer[1];
    const numericValue = Number(numericAnswer[2].replace(',', '.'));
    for (let offset = 1; unique.length < 3 && offset < 20; offset++) {
      const direction = offset % 2 === 0 ? -1 : 1;
      const candidate = `${prefix}${formatNumber(numericValue + direction * Math.ceil(offset / 2))}${numericAnswer[3]}`;
      if (candidate !== answer && !unique.includes(candidate)) unique.push(candidate);
    }
  }
  if (unique.length < 3) {
    throw new Error(`Unable to create three unique distractors for answer ${answer}`);
  }
  const options = shuffle([answer, ...unique.slice(0, 3)], random);
  return {
    options: options as [string, string, string, string],
    answerIndex: options.indexOf(answer),
  };
}

function validateGeneratedQuestion(question: GeneratedQuestion): boolean {
  if (!question.id || question.options.length !== 4) return false;
  if (question.answerIndex < 0 || question.answerIndex > 3) return false;
  if (new Set(question.options).size !== 4) return false;
  if (question.options[question.answerIndex] !== question.answerValue) return false;
  if (!question.question || !question.explanation) return false;
  return true;
}

function registerQuestion(
  topic: Topic,
  subtopic: string,
  difficulty: Difficulty,
  templateId: string,
  parameters: Record<string, number | string | number[]>,
  question: string,
  answerValue: string,
  explanation: string,
  distractors: string[],
  random: Random,
  generatorType: QuestionGeneratorType,
): GeneratedQuestion {
  const answerOptions = createOptions(answerValue, distractors, random);
  const generated: GeneratedQuestion = {
    id: `gen-${++generatedId}`,
    topic,
    subtopic,
    difficulty,
    question,
    options: answerOptions.options,
    answerIndex: answerOptions.answerIndex,
    explanation,
    generatorType,
    templateId,
    parameters,
    answerValue,
  };
  if (!validateGeneratedQuestion(generated)) {
    throw new Error(`Generated question failed validation: ${templateId}`);
  }
  generatedQuestions.set(generated.id, generated);
  return generated;
}

const TRIANGLE_ANGLE_MAX_ATTEMPTS = 200;
const TRIANGLE_ANGLE_FALLBACK = {
  c1: 2,
  c2: 3,
  constant1: 10,
  constant2: 20,
  x: 10,
} as const;

function linearExpression(coefficient: number, constant: number): string {
  const variable = `${coefficient}x`;
  if (constant === 0) return variable;
  return constant > 0 ? `${variable} + ${constant}` : `${variable} − ${Math.abs(constant)}`;
}

function buildTriangleAngleQuestion(
  difficulty: Difficulty,
  random: Random,
  parameters: { c1: number; c2: number; constant1: number; constant2: number; x: number },
): GeneratedQuestion {
  const { c1, c2, constant1, constant2, x } = parameters;
  const expression1 = linearExpression(c1, constant1);
  const expression2 = linearExpression(c2, constant2);
  const angle1 = c1 * x + constant1;
  const angle2 = c2 * x + constant2;
  const angle3 = 180 - angle1 - angle2;
  const coefficientSum = c1 + c2;
  const constantSum = constant1 + constant2 + angle3;
  const rightSide = 180 - constantSum;

  return registerQuestion(
    'Geometri', 'sudut', difficulty, 'triangle-angle-equation',
    { c1, c2, constant1, constant2, x, angle1, angle2, angle3 },
    `Sudut-sudut sebuah segitiga adalah (${expression1})°, (${expression2})°, dan ${angle3}°. Nilai x adalah...`,
    String(x),
    `Jumlah sudut segitiga = 180°, sehingga (${expression1}) + (${expression2}) + ${angle3} = 180° → `
      + `${coefficientSum}x + ${constantSum} = 180° → ${coefficientSum}x = ${rightSide} → x = ${x}. `
      + `Ketiga sudutnya ${angle1}°, ${angle2}°, dan ${angle3}°.`,
    [String(x + 1), String(x - 1), String(x + 2)],
    random, 'parametric',
  );
}

/**
 * Builds a triangle-angle equation from valid parameters. Angles are computed
 * from the parameters (never fabricated), so the equation has exactly one
 * solution and every angle stays strictly between 0° and 180°.
 */
export function generateTriangleAngleEquation(
  difficulty: Difficulty,
  random: Random,
): GeneratedQuestion {
  for (let attempt = 0; attempt < TRIANGLE_ANGLE_MAX_ATTEMPTS; attempt++) {
    const x = integer(random, 5, 20);
    const c1 = pick(random, [2, 3, 4]);
    const c2 = pick(random, [2, 3, 4].filter(value => value !== c1));
    const constant1 = integer(random, 5, 30);
    const constant2 = integer(random, 5, 30);
    const angle1 = c1 * x + constant1;
    const angle2 = c2 * x + constant2;
    const angle3 = 180 - angle1 - angle2;
    const isValid = angle1 > 0 && angle1 < 180
      && angle2 > 0 && angle2 < 180
      && angle3 > 0 && angle3 < 180
      && angle1 + angle2 + angle3 === 180
      && angle1 !== angle2;
    if (isValid) {
      return buildTriangleAngleQuestion(difficulty, random, { c1, c2, constant1, constant2, x });
    }
  }

  // Deterministic, hand-checked fallback: 2x + 10, 3x + 20, 100 => x = 10.
  return buildTriangleAngleQuestion(difficulty, random, TRIANGLE_ANGLE_FALLBACK);
}

function geometryQuestion(difficulty: Difficulty, random: Random): GeneratedQuestion {
  const range = DIFFICULTY_RANGES[difficulty];
  const template = integer(random, 0, 24);

  if (template === 0) {
    const side = integer(random, range.min, range.max);
    const answer = side * side;
    return registerQuestion(
      'Geometri', 'segiempat', difficulty, 'square-area', { side },
      `Luas persegi dengan panjang sisi ${side} cm adalah...`,
      `${answer} cm²`,
      `Luas persegi = sisi² = ${side}² = ${answer} cm².`,
      [`${side * 2} cm²`, `${side * 4} cm²`, `${side * side + side} cm²`],
      random, 'parametric',
    );
  }

  if (template === 1) {
    const length = integer(random, range.min + 3, range.max + 8);
    const width = integer(random, range.min, Math.max(range.min, length - 1));
    const answer = length * width;
    return registerQuestion(
      'Geometri', 'segiempat', difficulty, 'rectangle-area', { length, width },
      `Luas persegi panjang berukuran ${length} cm × ${width} cm adalah...`,
      `${answer} cm²`,
      `Luas = panjang × lebar = ${length} × ${width} = ${answer} cm².`,
      [`${2 * (length + width)} cm²`, `${length + width} cm²`, `${answer + width} cm²`],
      random, 'parametric',
    );
  }

  if (template === 2) {
    if (random() < 0.5) {
      const sideA = integer(random, range.min, range.max);
      const sideB = integer(random, range.min, range.max);
      const sideC = sideA + sideB - integer(random, 1, Math.max(1, Math.min(sideA, sideB)));
      const answer = sideA + sideB + sideC;
      return registerQuestion(
        'Geometri', 'segitiga', difficulty, 'triangle-perimeter',
        { sideA, sideB, sideC },
        `Keliling segitiga dengan panjang sisi ${sideA} cm, ${sideB} cm, dan ${sideC} cm adalah...`,
        `${answer} cm`,
        `Keliling = ${sideA} + ${sideB} + ${sideC} = ${answer} cm.`,
        [`${answer + 1} cm`, `${answer - 1} cm`, `${sideA + sideB} cm`],
        random, 'parametric',
      );
    }
    const base = integer(random, range.min, range.max);
    const height = integer(random, range.min, range.max);
    const area = base * height / 2;
    const answer = `${formatNumber(area)} cm²`;
    return registerQuestion(
      'Geometri', 'segitiga', difficulty, 'triangle-area', { base, height },
      `Luas segitiga dengan alas ${base} cm dan tinggi ${height} cm adalah...`,
      answer,
      `Luas = ½ × alas × tinggi = ½ × ${base} × ${height} = ${answer}.`,
      [`${formatNumber(base * height)} cm²`, `${formatNumber(area + base)} cm²`, `${formatNumber(area + height)} cm²`],
      random, 'parametric',
    );
  }

  if (template === 3) {
    const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]] as const;
    const [a, b, c] = pick(random, triples);
    return registerQuestion(
      'Geometri', 'teorema Pythagoras', difficulty, 'pythagorean-triple', { a, b, c },
      `Segitiga siku-siku memiliki sisi siku-siku ${a} cm dan ${b} cm. Sisi miringnya adalah...`,
      `${c} cm`,
      `c = √(${a}² + ${b}²) = √${a * a + b * b} = ${c} cm.`,
      [`${a + b} cm`, `${c + 1} cm`, `${Math.abs(b - a)} cm`],
      random, 'parametric',
    );
  }

  if (template === 4) {
    const radius = integer(random, range.min, range.max) * 7;
    const usePi22 = random() < 0.5;
    const piLabel = usePi22 ? '22/7' : '3,14';
    const circumference = usePi22 ? 2 * 22 / 7 * radius : 2 * 3.14 * radius;
    const area = usePi22 ? 22 / 7 * radius * radius : 3.14 * radius * radius;
    const askArea = random() < 0.5;
    const answer = askArea ? `${formatNumber(area)} cm²` : `${formatNumber(circumference)} cm`;
    return registerQuestion(
      'Geometri', 'lingkaran', difficulty, askArea ? 'circle-area' : 'circle-circumference',
      { radius, pi: piLabel },
      `Sebuah lingkaran berjari-jari ${radius} cm. Hitung ${askArea ? 'luas' : 'keliling'}nya dengan π = ${piLabel}.`,
      answer,
      askArea
        ? `L = πr² = ${piLabel} × ${radius}² = ${answer}.`
        : `K = 2πr = 2 × ${piLabel} × ${radius} = ${answer}.`,
      [askArea ? `${formatNumber(circumference)} cm²` : `${formatNumber(area)} cm`, `${formatNumber(area + radius)} cm`, `${formatNumber(circumference + radius)} cm`],
      random, 'parametric',
    );
  }

  if (template === 5 || template === 6) {
    const angle = integer(random, 20, 160);
    const answer = template === 5 ? 180 - angle : angle;
    const name = template === 5 ? 'pelurus' : 'bertolak belakang';
    return registerQuestion(
      'Geometri', 'sudut', difficulty, template === 5 ? 'supplementary-angle' : 'vertical-angle',
      { angle },
      template === 5
        ? `Dua sudut berpelurus. Jika salah satunya ${angle}°, sudut lainnya adalah...`
        : `Dua sudut bertolak belakang. Jika salah satunya ${angle}°, sudut lainnya adalah...`,
      `${answer}°`,
      template === 5
        ? `Sudut berpelurus berjumlah 180°, jadi 180° − ${angle}° = ${answer}°.`
        : `Sudut bertolak belakang sama besar, jadi sudut lainnya = ${answer}°.`,
      [`${angle + 10}°`, `${Math.abs(90 - angle)}°`, `${180 - answer}°`],
      random, 'parametric',
    );
  }

  if (template === 7) {
    return generateTriangleAngleEquation(difficulty, random);
  }

  if (template === 8 || template === 9) {
    const scaleNumerator = pick(random, [2, 3]);
    const scaleDenominator = pick(random, [2, 4, 5]);
    const original = integer(random, range.min, range.max);
    const scaled = original * scaleNumerator / scaleDenominator;
    if (template === 8) {
      return registerQuestion(
        'Geometri', 'kesebangunan', difficulty, 'similarity-length-scale',
        { original, scaleNumerator, scaleDenominator },
        `Sebuah panjang ${original} cm diperbesar dengan faktor ${scaleNumerator}/${scaleDenominator}. Panjang barunya adalah...`,
        `${formatNumber(scaled)} cm`,
        `Panjang baru = ${original} × ${scaleNumerator}/${scaleDenominator} = ${formatNumber(scaled)} cm.`,
        [`${formatNumber(original + scaled)} cm`, `${formatNumber(original * scaleDenominator / scaleNumerator)} cm`, `${formatNumber(scaled + 1)} cm`],
        random, 'parametric',
      );
    }
    const shadow = integer(random, 3, 12);
    const height = shadow * scaleNumerator / scaleDenominator;
    return registerQuestion(
      'Geometri', 'kesebangunan', difficulty, 'similarity-shadow',
      { shadow, scaleNumerator, scaleDenominator },
      `Perbandingan tinggi dan bayangan adalah ${scaleNumerator}:${scaleDenominator}. Jika bayangan pohon ${shadow} m, tingginya adalah...`,
      `${formatNumber(height)} m`,
      `Tinggi = ${scaleNumerator}/${scaleDenominator} × ${shadow} = ${formatNumber(height)} m.`,
      [`${formatNumber(shadow)} m`, `${formatNumber(height + 1)} m`, `${formatNumber(shadow * scaleDenominator / scaleNumerator)} m`],
      random, 'parametric',
    );
  }

  if (template === 10) {
    const scale = pick(random, [2, 3, 1.5]);
    const area = integer(random, 4, 12) * 4;
    const answer = area * scale * scale;
    return registerQuestion(
      'Geometri', 'kesebangunan', difficulty, 'similarity-area-scale', { area, scale },
      `Luas bangun kecil ${area} cm² diperbesar dengan faktor skala panjang ${scale}. Luas bangun besar adalah...`,
      `${formatNumber(answer)} cm²`,
      `Faktor luas = ${scale}². Luas baru = ${area} × ${scale}² = ${formatNumber(answer)} cm².`,
      [`${formatNumber(area * scale)} cm²`, `${formatNumber(area + scale)} cm²`, `${formatNumber(answer + area)} cm²`],
      random, 'parametric',
    );
  }

  if (template === 11) {
    const radius = integer(random, range.min, range.max) * 7;
    const angle = pick(random, [60, 90, 120, 180]);
    const usePi22 = random() < 0.5;
    const pi = usePi22 ? 22 / 7 : 3.14;
    const answer = angle / 360 * 2 * pi * radius;
    const piLabel = usePi22 ? '22/7' : '3,14';
    return registerQuestion(
      'Geometri', 'lingkaran', difficulty, 'arc-length', { radius, angle, pi: piLabel },
      `Panjang busur dengan jari-jari ${radius} cm dan sudut pusat ${angle}° adalah... (π = ${piLabel})`,
      `${formatNumber(answer)} cm`,
      `Panjang busur = ${angle}/360 × 2 × ${piLabel} × ${radius} = ${formatNumber(answer)} cm.`,
      [`${formatNumber(answer * 2)} cm`, `${formatNumber(answer + radius)} cm`, `${formatNumber(2 * pi * radius)} cm`],
      random, 'parametric',
    );
  }

  if (template === 12 || template === 13) {
    const baseArea = integer(random, range.min, range.max) * 5;
    const height = integer(random, range.min, range.max);
    const factor = template === 12 ? 1 : 1 / 3;
    const answer = baseArea * height * factor;
    return registerQuestion(
      'Geometri', 'bangun ruang', difficulty, template === 12 ? 'prism-volume' : 'pyramid-volume',
      { baseArea, height },
      `${template === 12 ? 'Prisma' : 'Limas'} memiliki luas alas ${baseArea} cm² dan tinggi ${height} cm. Volumenya adalah...`,
      `${formatNumber(answer)} cm³`,
      `${template === 12 ? 'V = luas alas × tinggi' : 'V = ⅓ × luas alas × tinggi'} = ${formatNumber(answer)} cm³.`,
      [`${formatNumber(baseArea * height)} cm³`, `${formatNumber(answer + baseArea)} cm³`, `${formatNumber(answer + height)} cm³`],
      random, 'parametric',
    );
  }

  const side = integer(random, range.min, range.max);
  const answer = 6 * side * side;
  return registerQuestion(
    'Geometri', 'bangun ruang', difficulty, 'cube-surface-area', { side },
    `Luas permukaan kubus dengan rusuk ${side} cm adalah...`,
    `${answer} cm²`,
    `Luas permukaan = 6s² = 6 × ${side}² = ${answer} cm².`,
    [`${side * side} cm²`, `${4 * side * side} cm²`, `${side ** 3} cm²`],
    random, 'parametric',
  );
}

function statisticQuestion(difficulty: Difficulty, random: Random): GeneratedQuestion {
  const range = DIFFICULTY_RANGES[difficulty];
  const template = integer(random, 0, 24);
  const size = template === 2 ? (integer(random, 2, 4) * 2) : (integer(random, 2, 4) * 2 + 1);
  let data: number[];

  if (template === 0) {
    data = Array.from({ length: size }, () => integer(random, range.min, range.max));
    const answer = data.reduce((sum, value) => sum + value, 0) / data.length;
    const answerText = formatNumber(answer);
    return registerQuestion(
      'Statistika', 'mean', difficulty, 'dataset-mean', { data },
      `Mean dari data ${data.join(', ')} adalah...`,
      answerText,
      `Mean = (${data.join(' + ')}) ÷ ${data.length} = ${formatNumber(data.reduce((sum, value) => sum + value, 0))} ÷ ${data.length} = ${answerText}.`,
      [formatNumber(answer + 1), formatNumber(answer - 1), formatNumber(answer + 2)],
      random, 'dataset',
    );
  }

  if (template === 1 || template === 2) {
    data = Array.from({ length: size }, () => integer(random, range.min, range.max)).sort((a, b) => a - b);
    const middle = template === 2
      ? (data[size / 2 - 1] + data[size / 2]) / 2
      : data[Math.floor(size / 2)];
    const answerText = formatNumber(middle);
    return registerQuestion(
      'Statistika', 'median', difficulty, template === 2 ? 'dataset-median-even' : 'dataset-median-odd', { data },
      `Median dari data ${data.join(', ')} adalah...`,
      answerText,
      template === 2
        ? `Data sudah diurutkan. Median = (${data[size / 2 - 1]} + ${data[size / 2]}) ÷ 2 = ${answerText}.`
        : `Data sudah diurutkan. Nilai tengah data ke-${Math.floor(size / 2) + 1} adalah ${answerText}.`,
      template === 2
        ? [formatNumber(data[size / 2 - 1]), formatNumber(data[size / 2]), formatNumber(middle + 1)]
        : [formatNumber(middle - 1), formatNumber(middle + 1), formatNumber(middle + 2)],
      random, 'dataset',
    );
  }

  if (template === 3) {
    const mode = integer(random, range.min, range.max);
    const counts = [2, 3, 4];
    const modeCount = pick(random, counts);
    data = Array.from({ length: modeCount }, () => mode);
    while (data.length < size) {
      const candidate = integer(random, range.min, range.max);
      if (candidate !== mode && data.filter(value => value === candidate).length < modeCount - 1) data.push(candidate);
    }
    data = shuffle(data, random);
    return registerQuestion(
      'Statistika', 'modus', difficulty, 'dataset-single-mode', { data, mode },
      `Modus dari data ${data.join(', ')} adalah...`,
      String(mode),
      `Nilai ${mode} muncul ${modeCount} kali, paling sering dibandingkan nilai lainnya.`,
      [String(mode - 1), String(mode + 1), String(mode + 2)],
      random, 'dataset',
    );
  }

  if (template === 4) {
    data = Array.from({ length: size }, () => integer(random, range.min, range.max));
    const answer = Math.max(...data) - Math.min(...data);
    return registerQuestion(
      'Statistika', 'distribusi', difficulty, 'dataset-range', { data },
      `Jangkauan dari data ${data.join(', ')} adalah...`,
      String(answer),
      `Jangkauan = nilai terbesar − nilai terkecil = ${Math.max(...data)} − ${Math.min(...data)} = ${answer}.`,
      [String(answer + 1), String(Math.max(...data)), String(answer + 2)],
      random, 'dataset',
    );
  }

  if (template === 5 || template === 6) {
    data = Array.from({ length: 7 }, () => integer(random, range.min, range.max)).sort((a, b) => a - b);
    const lower = data.slice(0, 3);
    const upper = data.slice(4);
    const answer = template === 5 ? lower[1] : upper[1];
    const label = template === 5 ? 'Q1' : 'Q3';
    return registerQuestion(
      'Statistika', 'kuartil', difficulty, template === 5 ? 'quartile-lower' : 'quartile-upper', { data },
      `${label} dari data ${data.join(', ')} adalah...`,
      String(answer),
      `Median data adalah ${data[3]}. Bagian ${template === 5 ? 'bawah' : 'atas'} memiliki nilai tengah ${answer}, sehingga ${label} = ${answer}.`,
      [String(answer - 1), String(answer + 1), String(data[3])],
      random, 'dataset',
    );
  }

  if (template === 7 || template === 8) {
    data = Array.from({ length: 8 }, () => integer(random, range.min, range.max)).sort((a, b) => a - b);
    const q1 = (data[1] + data[2]) / 2;
    const q3 = (data[5] + data[6]) / 2;
    const answer = template === 7 ? q3 - q1 : (q3 - q1) / 2;
    const name = template === 7 ? 'Jangkauan interkuartil' : 'Simpangan kuartil';
    return registerQuestion(
      'Statistika', 'kuartil', difficulty, template === 7 ? 'interquartile-range' : 'quartile-deviation', { data },
      `${name} dari data ${data.join(', ')} adalah...`,
      formatNumber(answer),
      `Q1 = (${data[1]} + ${data[2]}) ÷ 2 dan Q3 = (${data[5]} + ${data[6]}) ÷ 2. ${name} = ${formatNumber(answer)}.`,
      [formatNumber(answer + 1), formatNumber(Math.max(0, answer - 1)), formatNumber(q3 + q1)],
      random, 'dataset',
    );
  }

  if (template === 9) {
    const n1 = integer(random, 10, 30);
    const n2 = integer(random, 10, 30);
    const mean1 = integer(random, range.min, range.max);
    const mean2 = integer(random, range.min, range.max);
    const answer = (n1 * mean1 + n2 * mean2) / (n1 + n2);
    return registerQuestion(
      'Statistika', 'mean', difficulty, 'combined-mean-two-groups', { n1, n2, mean1, mean2 },
      `Kelompok A terdiri atas ${n1} data dengan mean ${mean1}, sedangkan kelompok B terdiri atas ${n2} data dengan mean ${mean2}. Mean gabungannya adalah...`,
      formatNumber(answer),
      `Mean gabungan = (${n1}×${mean1} + ${n2}×${mean2}) ÷ ${n1 + n2} = ${formatNumber(answer)}.`,
      [formatNumber(mean1), formatNumber(mean2), formatNumber((mean1 + mean2) / 2)],
      random, 'parametric',
    );
  }

  if (template === 10 || template === 11) {
    const n = integer(random, 5, 15);
    const mean = integer(random, range.min, range.max);
    const value = integer(random, range.min, range.max);
    const answer = template === 10
      ? (n * mean + value) / (n + 1)
      : (n * mean - value) / (n - 1);
    const action = template === 10 ? `ditambah data ${value}` : `data ${value} dihapus`;
    return registerQuestion(
      'Statistika', 'mean', difficulty, template === 10 ? 'mean-after-addition' : 'mean-after-removal',
      { n, mean, value },
      `Mean ${n} data adalah ${mean}. Jika ${action}, mean yang baru adalah...`,
      formatNumber(answer),
      template === 10
        ? `Jumlah awal = ${n}×${mean}. Mean baru = (${n}×${mean} + ${value}) ÷ ${n + 1} = ${formatNumber(answer)}.`
        : `Jumlah awal = ${n}×${mean}. Mean baru = (${n}×${mean} − ${value}) ÷ ${n - 1} = ${formatNumber(answer)}.`,
      [formatNumber(mean), formatNumber(answer + 1), formatNumber(answer - 1)],
      random, 'parametric',
    );
  }

  if (template === 12) {
    const n = integer(random, 5, 12);
    const mean = integer(random, range.min, range.max);
    const known = Array.from({ length: n - 1 }, () => integer(random, range.min, range.max));
    const missing = n * mean - known.reduce((sum, value) => sum + value, 0);
    return registerQuestion(
      'Statistika', 'mean', difficulty, 'unknown-data-from-mean', { n, mean, data: known, missing },
      `Rata-rata ${n} bilangan adalah ${mean}. Jika ${known.join(', ')} adalah ${n - 1} bilangan di antaranya, bilangan yang belum diketahui adalah...`,
      String(missing),
      `Jumlah seluruh data = ${n}×${mean} = ${n * mean}. Jumlah data yang diketahui = ${known.reduce((sum, value) => sum + value, 0)}. Bilangan yang belum diketahui = ${missing}.`,
      [String(missing + 1), String(missing - 1), String(mean)],
      random, 'parametric',
    );
  }

  if (template === 13) {
    const mean = integer(random, range.min, range.max);
    const add = integer(random, 1, 8);
    const multiplier = pick(random, [2, 3]);
    const answer = mean * multiplier + add;
    return registerQuestion(
      'Statistika', 'mean', difficulty, 'mean-linear-transformation', { mean, add, multiplier },
      `Mean suatu data adalah ${mean}. Jika setiap data dikalikan ${multiplier} lalu ditambah ${add}, mean baru adalah...`,
      String(answer),
      `Mean baru = (${mean}×${multiplier}) + ${add} = ${answer}.`,
      [String(mean + add), String(mean * multiplier), String(answer - add)],
      random, 'parametric',
    );
  }

  if (template >= 14 && template <= 17) {
    const values = [integer(random, range.min, range.max), integer(random, range.min, range.max + 4), integer(random, range.min, range.max + 8)];
    const frequencies = [integer(random, 2, 6), integer(random, 2, 6), integer(random, 2, 6)];
    if (template === 16) frequencies[1] = Math.max(frequencies[0], frequencies[2]) + 1;
    const total = frequencies.reduce((sum, value) => sum + value, 0);
    if (template === 17) {
      return registerQuestion(
        'Statistika', 'distribusi', difficulty, 'frequency-total', { values, frequencies },
        `Tabel frekuensi memiliki frekuensi ${frequencies.join(', ')}. Jumlah seluruh data adalah...`,
        String(total),
        `Jumlah seluruh data = ${frequencies.join(' + ')} = ${total}.`,
        [String(total + 1), String(total - 1), String(Math.max(...frequencies))],
        random, 'dataset',
      );
    }
    if (template === 16) {
      const answer = values[1];
      return registerQuestion(
        'Statistika', 'modus', difficulty, 'frequency-mode', { values, frequencies },
        `Nilai ${values.join(', ')} memiliki frekuensi ${frequencies.join(', ')}. Modusnya adalah...`,
        String(answer),
        `Frekuensi terbesar adalah ${frequencies[1]}, sehingga modus = ${answer}.`,
        [String(values[0]), String(values[2]), String(answer + 1)],
        random, 'dataset',
      );
    }
    if (template === 15) {
      const cumulative = frequencies[0] + frequencies[1];
      const answer = cumulative >= Math.ceil(total / 2) ? values[1] : values[2];
      return registerQuestion(
        'Statistika', 'median', difficulty, 'frequency-median', { values, frequencies },
        `Nilai ${values.join(', ')} memiliki frekuensi ${frequencies.join(', ')}. Median data tersebut adalah...`,
        String(answer),
        `Frekuensi kumulatif melewati posisi tengah pada nilai ${answer}, sehingga median = ${answer}.`,
        [String(values[0]), String(values[2]), String(values[2] + 1)],
        random, 'dataset',
      );
    }
    const answer = (values[0] * frequencies[0] + values[1] * frequencies[1] + values[2] * frequencies[2]) / total;
    return registerQuestion(
      'Statistika', 'mean', difficulty, 'frequency-mean', { values, frequencies },
      `Nilai ${values.join(', ')} memiliki frekuensi ${frequencies.join(', ')}. Mean data tersebut adalah...`,
      formatNumber(answer),
      `Mean = (${values.map((value, index) => `${value}×${frequencies[index]}`).join(' + ')}) ÷ ${total} = ${formatNumber(answer)}.`,
      [formatNumber(answer + 1), formatNumber(answer - 1), formatNumber(values[1])],
      random, 'dataset',
    );
  }

  if (template >= 18 && template <= 20) {
    const lower = integer(random, 40, 70);
    const width = 10;
    const frequencies = [integer(random, 3, 8), integer(random, 8, 16), integer(random, 3, 8)];
    const intervals = [lower, lower + width, lower + width * 2];
    const total = frequencies.reduce((sum, value) => sum + value, 0);
    const midpoints = intervals.map(value => value + 4.5);
    if (template === 18) {
      const answer = midpoints.reduce((sum, value, index) => sum + value * frequencies[index], 0) / total;
      return registerQuestion(
        'Statistika', 'data berkelompok', difficulty, 'grouped-mean', { intervals, frequencies },
        `Tiga kelas data memiliki titik tengah ${midpoints.join(', ')} dan frekuensi ${frequencies.join(', ')}. Mean data berkelompok adalah...`,
        formatNumber(answer),
        `Mean = Σ(f×xi) ÷ Σf = ${formatNumber(answer)}.`,
        [formatNumber(answer + 1), formatNumber(answer - 1), formatNumber(midpoints[1])],
        random, 'dataset',
      );
    }
    if (template === 19) {
      const position = (total + 1) / 2;
      const answer = position <= frequencies[0]
        ? midpoints[0]
        : position <= frequencies[0] + frequencies[1] ? midpoints[1] : midpoints[2];
      return registerQuestion(
        'Statistika', 'data berkelompok', difficulty, 'grouped-median', { intervals, frequencies },
        `Kelas data berkelompok memiliki frekuensi ${frequencies.join(', ')}. Median berada pada kelas dengan titik tengah...`,
        formatNumber(answer),
        `Frekuensi kumulatif menentukan kelas median. Titik tengah kelas median adalah ${formatNumber(answer)}.`,
        [formatNumber(midpoints[0]), formatNumber(midpoints[2]), formatNumber(answer + 5)],
        random, 'dataset',
      );
    }
    const modeIndex = frequencies.indexOf(Math.max(...frequencies));
    const answer = midpoints[modeIndex];
    return registerQuestion(
      'Statistika', 'data berkelompok', difficulty, 'grouped-mode', { intervals, frequencies },
      `Kelas data berkelompok memiliki frekuensi ${frequencies.join(', ')}. Titik tengah kelas modus adalah...`,
      formatNumber(answer),
      `Frekuensi terbesar adalah ${frequencies[modeIndex]}, sehingga kelas modus memiliki titik tengah ${formatNumber(answer)}.`,
      [formatNumber(midpoints[(modeIndex + 1) % 3]), formatNumber(midpoints[(modeIndex + 2) % 3]), formatNumber(answer + 5)],
      random, 'dataset',
    );
  }

  if (template === 21 || template === 22 || template === 23 || template === 24) {
    const total = integer(random, 4, 20) * 10;
    const percent = pick(random, [20, 25, 30, 40]);
    if (template === 21) {
      const answer = percent;
      const count = total * percent / 100;
      return registerQuestion(
        'Statistika', 'diagram', difficulty, 'category-percentage', { total, count },
        `Dari ${total} responden, ${count} orang memilih kategori A. Persentase kategori A adalah...`,
        `${answer}%`,
        `Persentase = ${count} ÷ ${total} × 100% = ${answer}%.`,
        [`${answer + 5}%`, `${answer - 5}%`, `${100 - answer}%`],
        random, 'parametric',
      );
    }
    if (template === 22) {
      const answer = percent / 100 * 360;
      return registerQuestion(
        'Statistika', 'diagram', difficulty, 'circle-angle-from-percentage', { percent },
        `Sektor diagram lingkaran sebesar ${percent}% memiliki sudut pusat...`,
        `${answer}°`,
        `Sudut pusat = ${percent}% × 360° = ${answer}°.`,
        [`${answer + 30}°`, `${answer - 30}°`, `${360 - answer}°`],
        random, 'parametric',
      );
    }
    if (template === 23) {
      const answer = total * percent / 100;
      return registerQuestion(
        'Statistika', 'diagram', difficulty, 'count-from-percentage', { total, percent },
        `Sebanyak ${percent}% dari ${total} siswa memilih kegiatan A. Banyak siswa tersebut adalah...`,
        String(answer),
        `${percent}% × ${total} = ${answer} siswa.`,
        [String(answer + 5), String(answer - 5), String(total - answer)],
        random, 'parametric',
      );
    }
    const other = pick(random, [15, 20, 25, 30]);
    const answer = 100 - other - percent;
    return registerQuestion(
      'Statistika', 'diagram', difficulty, 'remaining-percentage', { percent, other },
      `Kategori A sebesar ${percent}% dan kategori B sebesar ${other}%. Persentase kategori sisanya adalah...`,
      `${answer}%`,
      `Persentase sisa = 100% − ${percent}% − ${other}% = ${answer}%.`,
      [`${answer + 5}%`, `${answer - 5}%`, `${100 - answer}%`],
      random, 'parametric',
    );
  }

  throw new Error(`Unsupported statistics template index: ${template}`);
}

function integerQuestion(difficulty: Difficulty, random: Random): GeneratedQuestion {
  const range = DIFFICULTY_RANGES[difficulty];
  const template = integer(random, 0, 17);
  if (template === 0) {
    const a = integer(random, -range.max, range.max);
    const b = integer(random, -range.max, range.max);
    const answer = a + b;
    return registerQuestion(
      'Bilangan', 'bilangan bulat', difficulty, 'integer-addition', { a, b },
      `Hitunglah ${a} + (${b})!`,
      String(answer),
      `${a} + (${b}) = ${answer}.`,
      [String(answer + 1), String(answer - 1), String(-answer)],
      random, 'parametric',
    );
  }

  if (template === 1) {
    const denominator = integer(random, 2, 9);
    const a = integer(random, 1, denominator - 1);
    const b = integer(random, 1, denominator - 1);
    const numerator = a + b;
    const answer = fraction(numerator, denominator);
    return registerQuestion(
      'Bilangan', 'pecahan', difficulty, 'fraction-addition', { a, b, denominator },
      `Hitunglah ${a}/${denominator} + ${b}/${denominator}!`,
      answer,
      `Penyebut sama, jadi (${a} + ${b})/${denominator} = ${answer}.`,
      [fraction(Math.max(1, numerator - 1), denominator), fraction(numerator + 1, denominator), fraction(a * b, denominator)],
      random, 'parametric',
    );
  }

  if (template === 2) {
    const base = integer(random, 2, 9);
    const percent = pick(random, [10, 20, 25, 50]);
    const value = base * 20;
    const answer = value * percent / 100;
    return registerQuestion(
      'Bilangan', 'persen', difficulty, 'percentage-of-value', { percent, value },
      `Berapa ${percent}% dari ${value}?`,
      formatNumber(answer),
      `${percent}% × ${value} = ${formatNumber(answer)}.`,
      [formatNumber(answer + base), formatNumber(answer - base), formatNumber(value - answer)],
      random, 'parametric',
    );
  }

  if (template === 3) {
    const base = integer(random, 2, 12);
    const exponent = integer(random, 2, 4);
    const isPower = random() < 0.5;
    if (isPower) {
      const answer = base ** exponent;
      return registerQuestion(
        'Bilangan', 'pangkat', difficulty, 'integer-power', { base, exponent },
        `Hitunglah ${base}^${exponent}!`,
        String(answer),
        `${base}^${exponent} = ${Array.from({ length: exponent }, () => base).join(' × ')} = ${answer}.`,
        [String(base * exponent), String(answer + base), String(answer - base)],
        random, 'parametric',
      );
    }
    const radicand = base * base;
    return registerQuestion(
      'Bilangan', 'akar', difficulty, 'perfect-square-root', { base, radicand },
      `Hitunglah √${radicand}!`,
      String(base),
      `Karena ${base} × ${base} = ${radicand}, maka √${radicand} = ${base}.`,
      [String(base - 1), String(base + 1), String(radicand)],
      random, 'parametric',
    );
  }

  if (template === 4 || template === 5 || template === 6) {
    const denominatorA = integer(random, 2, 9);
    const denominatorB = integer(random, 2, 9);
    const numeratorA = integer(random, 1, denominatorA - 1);
    const numeratorB = integer(random, 1, denominatorB - 1);
    const common = denominatorA * denominatorB;
    const numerator = template === 4
      ? numeratorA * denominatorB - numeratorB * denominatorA
      : template === 5
        ? numeratorA * numeratorB
        : numeratorA * denominatorB;
    const denominator = template === 4 || template === 5 ? common : denominatorA * numeratorB;
    const answer = fraction(numerator, denominator);
    const operation = template === 4 ? '−' : template === 5 ? '×' : '÷';
    return registerQuestion(
      'Bilangan', 'pecahan', difficulty,
      template === 4 ? 'fraction-subtraction-different-denominators' : template === 5 ? 'fraction-multiplication' : 'fraction-division',
      { numeratorA, denominatorA, numeratorB, denominatorB },
      `Hitunglah ${numeratorA}/${denominatorA} ${operation} ${numeratorB}/${denominatorB}!`,
      answer,
      template === 4
        ? `Samakan penyebut: (${numeratorA}×${denominatorB} − ${numeratorB}×${denominatorA})/${common} = ${answer}.`
        : template === 5
          ? `Kalikan pembilang dan penyebut: (${numeratorA}×${numeratorB})/(${denominatorA}×${denominatorB}) = ${answer}.`
          : `Ubah pembagian menjadi perkalian kebalikan: ${numeratorA}/${denominatorA} × ${denominatorB}/${numeratorB} = ${answer}.`,
      [fraction(numerator + 1, denominator), fraction(Math.max(1, numerator - 1), denominator), fraction(numeratorA + numeratorB, denominator)],
      random, 'parametric',
    );
  }

  if (template === 7) {
    const whole = integer(random, 1, 6);
    const numerator = integer(random, 1, 3);
    const denominator = integer(random, 4, 9);
    const answer = whole + numerator / denominator;
    return registerQuestion(
      'Bilangan', 'pecahan', difficulty, 'mixed-number-addition',
      { whole, numerator, denominator },
      `Ubahlah ${whole} ${numerator}/${denominator} menjadi pecahan biasa!`,
      fraction(whole * denominator + numerator, denominator),
      `${whole} ${numerator}/${denominator} = (${whole}×${denominator} + ${numerator})/${denominator} = ${fraction(whole * denominator + numerator, denominator)}.`,
      [fraction(whole * denominator - numerator, denominator), fraction(whole + numerator, denominator), formatNumber(answer)],
      random, 'parametric',
    );
  }

  if (template === 8) {
    const denominator = pick(random, [2, 4, 5, 8, 10, 20]);
    const numerator = integer(random, 1, denominator - 1);
    const answer = numerator / denominator;
    return registerQuestion(
      'Bilangan', 'desimal', difficulty, 'fraction-to-decimal',
      { numerator, denominator },
      `Ubahlah ${numerator}/${denominator} menjadi bentuk desimal!`,
      formatNumber(answer),
      `${numerator}/${denominator} = ${formatNumber(answer)}.`,
      [formatNumber(answer + 0.1), formatNumber(answer - 0.1), `${numerator * 10}%`],
      random, 'parametric',
    );
  }

  if (template === 9 || template === 10) {
    const price = integer(random, 10, 80) * 10000;
    const first = pick(random, [10, 20, 25]);
    const second = pick(random, [5, 10, 15]);
    const answer = template === 9
      ? price * (1 - first / 100)
      : price * (1 - first / 100) * (1 - second / 100);
    return registerQuestion(
      'Bilangan', 'aritmetika sosial', difficulty, template === 9 ? 'discount' : 'tiered-discount',
      { price, first, second },
      template === 9
        ? `Harga sebuah barang Rp${price.toLocaleString('id-ID')} mendapat diskon ${first}%. Harga setelah diskon adalah...`
        : `Harga sebuah barang Rp${price.toLocaleString('id-ID')} mendapat diskon ${first}% lalu ${second}%. Harga akhirnya adalah...`,
      `Rp${formatNumber(answer).replace('.', ',')}`,
      template === 9
        ? `Harga akhir = ${price} × (1 − ${first}/100) = Rp${formatNumber(answer)}.`
        : `Harga akhir = ${price} × (1 − ${first}/100) × (1 − ${second}/100) = Rp${formatNumber(answer)}.`,
      [`Rp${formatNumber(price * (1 - (first + second) / 100))}`, `Rp${formatNumber(price - first)}`, `Rp${formatNumber(answer + 10000)}`],
      random, 'parametric',
    );
  }

  if (template === 11) {
    const cost = integer(random, 10, 50) * 10000;
    const profitPercent = pick(random, [10, 20, 25]);
    const selling = cost * (1 + profitPercent / 100);
    return registerQuestion(
      'Bilangan', 'aritmetika sosial', difficulty, 'profit-percentage',
      { cost, profitPercent },
      `Harga beli barang Rp${cost.toLocaleString('id-ID')}. Jika keuntungan ${profitPercent}%, harga jualnya adalah...`,
      `Rp${formatNumber(selling)}`,
      `Harga jual = harga beli × (1 + ${profitPercent}/100) = Rp${formatNumber(selling)}.`,
      [`Rp${formatNumber(cost + profitPercent)}`, `Rp${formatNumber(cost * profitPercent / 100)}`, `Rp${formatNumber(selling + 10000)}`],
      random, 'parametric',
    );
  }

  if (template === 12) {
    const principal = integer(random, 10, 50) * 10000;
    const rate = pick(random, [4, 6, 8]);
    const months = pick(random, [6, 12, 18]);
    const answer = principal * (1 + rate / 100 * months / 12);
    return registerQuestion(
      'Bilangan', 'aritmetika sosial', difficulty, 'simple-interest',
      { principal, rate, months },
      `Tabungan Rp${principal.toLocaleString('id-ID')} mendapat bunga tunggal ${rate}% per tahun selama ${months} bulan. Nilai akhirnya adalah...`,
      `Rp${formatNumber(answer)}`,
      `Nilai akhir = modal × (1 + ${rate}/100 × ${months}/12) = Rp${formatNumber(answer)}.`,
      [`Rp${formatNumber(principal + principal * rate / 100)}`, `Rp${formatNumber(answer - 10000)}`, `Rp${formatNumber(answer + 10000)}`],
      random, 'parametric',
    );
  }

  if (template === 13 || template === 14) {
    const ratioA = integer(random, 2, 5);
    const ratioB = integer(random, 2, 6);
    const total = (ratioA + ratioB) * integer(random, 3, 10);
    const answer = template === 13
      ? total * ratioA / (ratioA + ratioB)
      : total * ratioB / (ratioA + ratioB);
    return registerQuestion(
      'Bilangan', 'perbandingan', difficulty, template === 13 ? 'ratio-direct' : 'ratio-inverse',
      { ratioA, ratioB, total },
      `Perbandingan A dan B adalah ${ratioA}:${ratioB}. Jika jumlah keduanya ${total}, nilai ${template === 13 ? 'A' : 'B'} adalah...`,
      String(answer),
      `Jumlah bagian = ${ratioA} + ${ratioB}. Nilai yang ditanyakan = ${template === 13 ? ratioA : ratioB}/${ratioA + ratioB} × ${total} = ${answer}.`,
      [String(total / 2), String(answer + 1), String(answer - 1)],
      random, 'parametric',
    );
  }

  if (template === 15) {
    const scale = pick(random, [100, 200, 500000]);
    const mapDistance = integer(random, 2, 8);
    const answer = mapDistance * scale;
    return registerQuestion(
      'Bilangan', 'skala', difficulty, 'map-scale',
      { scale, mapDistance },
      `Pada peta berskala 1:${scale.toLocaleString('id-ID')}, jarak pada peta ${mapDistance} cm. Jarak sebenarnya dalam cm adalah...`,
      `${answer} cm`,
      `Jarak sebenarnya = ${mapDistance} × ${scale} = ${answer} cm.`,
      [`${answer / 2} cm`, `${answer + scale} cm`, `${mapDistance + scale} cm`],
      random, 'parametric',
    );
  }

  if (template === 16) {
    const coefficient = integer(random, 2, 8);
    const solution = integer(random, 2, 20);
    const constant = integer(random, 1, 20);
    const right = coefficient * solution + constant;
    return registerQuestion(
      'Bilangan', 'persamaan linear', difficulty, 'linear-equation',
      { coefficient, constant, right, solution },
      `Penyelesaian dari ${coefficient}x + ${constant} = ${right} adalah...`,
      `x = ${solution}`,
      `${coefficient}x = ${right} − ${constant} = ${right - constant}, sehingga x = ${solution}.`,
      [`x = ${solution + 1}`, `x = ${solution - 1}`, `x = ${right}`],
      random, 'parametric',
    );
  }

  const root1 = integer(random, 1, 8);
  const root2 = integer(random, 1, 8);
  const sum = root1 + root2;
  const product = root1 * root2;
  return registerQuestion(
    'Bilangan', 'persamaan kuadrat', difficulty, 'factored-quadratic',
    { root1, root2, sum, product },
    `Akar-akar persamaan x² − ${sum}x + ${product} = 0 adalah...`,
    `x = ${root1} atau x = ${root2}`,
    `x² − ${sum}x + ${product} = (x − ${root1})(x − ${root2}), sehingga x = ${root1} atau x = ${root2}.`,
    [`x = ${-root1} atau x = ${-root2}`, `x = ${root1 + 1} atau x = ${root2 + 1}`, `x = ${product}`],
    random, 'parametric',
  );
}

function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function questionSignature(question: GeneratedQuestion): string {
  return `${question.templateId}|${JSON.stringify(question.parameters)}|${question.answerValue}`;
}

export function generateQuestionPool(
  topic: Topic,
  difficulty: Difficulty,
  count: number,
  seed = Date.now(),
): MathQuestion[] {
  const random = createRandom(seed);
  const result: GeneratedQuestion[] = [];
  const signatures = new Set<string>();
  const contentKeys = new Set<string>();
  let attempts = 0;

  while (result.length < count && attempts < count * 100) {
    attempts++;
    const question = topic === 'Geometri'
      ? geometryQuestion(difficulty, random)
      : topic === 'Statistika'
        ? statisticQuestion(difficulty, random)
        : integerQuestion(difficulty, random);
    const signature = questionSignature(question);
    const contentKey = questionKey(question);
    if (!signatures.has(signature) && !contentKeys.has(contentKey)) {
      signatures.add(signature);
      contentKeys.add(contentKey);
      result.push(question);
    } else {
      generatedQuestions.delete(question.id);
    }
  }

  return result;
}

export function getGeneratedQuestionById(id: string): MathQuestion | undefined {
  return generatedQuestions.get(id);
}

export function getGeneratedQuestionMetadata(id: string): GeneratedQuestion | undefined {
  return generatedQuestions.get(id);
}

export function validateQuestion(question: MathQuestion): boolean {
  const generated = generatedQuestions.get(question.id);
  if (generated) return validateGeneratedQuestion(generated);
  return question.options.length === 4
    && new Set(question.options).size === 4
    && question.answerIndex >= 0
    && question.answerIndex < 4
    && Boolean(question.question)
    && Boolean(question.explanation);
}

export function clearGeneratedQuestions(): void {
  generatedQuestions.clear();
}
