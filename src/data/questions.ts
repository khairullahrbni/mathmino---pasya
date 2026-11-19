import { MathQuestion, Topic } from '../types';
import {
  generateQuestionPool,
  getGeneratedQuestionById,
  validateQuestion,
} from './questionGenerator';
import { questionKey } from './questionIdentity';

/** 28 domino tiles need two distinct question ids each; gameplay then draws from the same pool. */
export const MIN_RUNTIME_QUESTION_POOL = 56;

export const QUESTION_BANK: MathQuestion[] = [
  // ==========================================
  // GEOMETRI (22 Questions)
  // ==========================================
  {
    id: 'geo-01',
    topic: 'Geometri',
    subtopic: 'sudut',
    difficulty: 'Mudah',
    question: 'Besar sudut siku-siku adalah...',
    options: ['45°', '90°', '180°', '360°'],
    answerIndex: 1,
    explanation: 'Sudut siku-siku selalu berukuran tepat 90°.'
  },
  {
    id: 'geo-02',
    topic: 'Geometri',
    subtopic: 'segitiga',
    difficulty: 'Mudah',
    question: 'Jumlah ketiga sudut dalam segitiga selalu sama dengan...',
    options: ['90°', '180°', '270°', '360°'],
    answerIndex: 1,
    explanation: 'Total jumlah sudut pada semua jenis segitiga adalah 180°.'
  },
  {
    id: 'geo-03',
    topic: 'Geometri',
    subtopic: 'segiempat',
    difficulty: 'Mudah',
    question: 'Keliling persegi dengan panjang sisi 7 cm adalah...',
    options: ['14 cm', '21 cm', '28 cm', '49 cm'],
    answerIndex: 2,
    explanation: 'Keliling persegi = 4 × sisi = 4 × 7 = 28 cm.'
  },
  {
    id: 'geo-04',
    topic: 'Geometri',
    subtopic: 'segiempat',
    difficulty: 'Mudah',
    question: 'Luas persegi panjang dengan panjang 12 cm dan lebar 5 cm adalah...',
    options: ['34 cm²', '50 cm²', '60 cm²', '70 cm²'],
    answerIndex: 2,
    explanation: 'Luas persegi panjang = p × l = 12 × 5 = 60 cm².'
  },
  {
    id: 'geo-05',
    topic: 'Geometri',
    subtopic: 'sudut',
    difficulty: 'Mudah',
    question: 'Dua sudut saling berpelurus. Jika sudut A = 65°, besar sudut pelurusnya adalah...',
    options: ['25°', '115°', '125°', '135°'],
    answerIndex: 1,
    explanation: 'Sudut berpelurus = 180° - 65° = 115°.'
  },
  {
    id: 'geo-06',
    topic: 'Geometri',
    subtopic: 'lingkaran',
    difficulty: 'Mudah',
    question: 'Jika jari-jari lingkaran (r) = 7 cm, berapa kelilingnya? (π = 22/7)',
    options: ['22 cm', '44 cm', '88 cm', '154 cm'],
    answerIndex: 1,
    explanation: 'Keliling = 2 × π × r = 2 × 22/7 × 7 = 44 cm.'
  },
  {
    id: 'geo-07',
    topic: 'Geometri',
    subtopic: 'teorema Pythagoras',
    difficulty: 'Mudah',
    question: 'Segitiga siku-siku memiliki sisi siku-siku 3 cm dan 4 cm. Sisi miringnya adalah...',
    options: ['5 cm', '6 cm', '7 cm', '8 cm'],
    answerIndex: 0,
    explanation: 'c = √(3² + 4²) = √(9 + 16) = √25 = 5 cm.'
  },
  {
    id: 'geo-08',
    topic: 'Geometri',
    subtopic: 'bangun ruang',
    difficulty: 'Mudah',
    question: 'Banyak sisi pada bangun kubus adalah...',
    options: ['4', '6', '8', '12'],
    answerIndex: 1,
    explanation: 'Kubus memiliki 6 buah bidang sisi yang kongruen.'
  },
  {
    id: 'geo-09',
    topic: 'Geometri',
    subtopic: 'garis',
    difficulty: 'Sedang',
    question: 'Dua garis sejajar dipotong sebuah garis transversal. Pasangan sudut luar berseberangan besarnya...',
    options: ['Berbeda', 'Jumlahnya 90°', 'Sama besar', 'Jumlahnya 180°'],
    answerIndex: 2,
    explanation: 'Sudut luar berseberangan pada dua garis sejajar selalu sama besar.'
  },
  {
    id: 'geo-10',
    topic: 'Geometri',
    subtopic: 'teorema Pythagoras',
    difficulty: 'Sedang',
    question: 'Panjang hipotenusa 13 cm dan satu sisi tegak 5 cm. Panjang sisi tegak lainnya adalah...',
    options: ['8 cm', '10 cm', '12 cm', '14 cm'],
    answerIndex: 2,
    explanation: 'b = √(13² - 5²) = √(169 - 25) = √144 = 12 cm.'
  },
  {
    id: 'geo-11',
    topic: 'Geometri',
    subtopic: 'lingkaran',
    difficulty: 'Sedang',
    question: 'Luas lingkaran dengan diameter 14 cm adalah... (π = 22/7)',
    options: ['88 cm²', '154 cm²', '308 cm²', '616 cm²'],
    answerIndex: 1,
    explanation: 'r = 7 cm, Luas = π × r² = 22/7 × 49 = 154 cm².'
  },
  {
    id: 'geo-12',
    topic: 'Geometri',
    subtopic: 'bangun ruang',
    difficulty: 'Sedang',
    question: 'Volume balok dengan p = 8 cm, l = 5 cm, dan t = 6 cm adalah...',
    options: ['120 cm³', '240 cm³', '300 cm³', '480 cm³'],
    answerIndex: 1,
    explanation: 'Volume balok = 8 × 5 × 6 = 240 cm³.'
  },
  {
    id: 'geo-13',
    topic: 'Geometri',
    subtopic: 'segiempat',
    difficulty: 'Sedang',
    question: 'Belah ketupat memiliki diagonal 12 cm dan 16 cm. Luas belah ketupat adalah...',
    options: ['96 cm²', '120 cm²', '192 cm²', '216 cm²'],
    answerIndex: 0,
    explanation: 'Luas = (d1 × d2) / 2 = (12 × 16) / 2 = 96 cm².'
  },
  {
    id: 'geo-14',
    topic: 'Geometri',
    subtopic: 'lingkaran',
    difficulty: 'Sedang',
    question: 'Sudut pusat juring 60° pada lingkaran dengan r = 21 cm. Panjang busurnya adalah...',
    options: ['11 cm', '22 cm', '33 cm', '44 cm'],
    answerIndex: 1,
    explanation: 'Panjang busur = (60°/360°) × 2 × 22/7 × 21 = 1/6 × 132 = 22 cm.'
  },
  {
    id: 'geo-15',
    topic: 'Geometri',
    subtopic: 'kesebangunan',
    difficulty: 'Sedang',
    question: 'Sebuah foto berukuran 4 cm × 6 cm diperbesar sebangun sehingga lebarnya 12 cm. Panjang foto menjadi...',
    options: ['8 cm', '14 cm', '16 cm', '18 cm'],
    answerIndex: 3,
    explanation: 'Skala perbesaran = 12 / 4 = 3, maka panjang = 6 × 3 = 18 cm.'
  },
  {
    id: 'geo-16',
    topic: 'Geometri',
    subtopic: 'bangun ruang',
    difficulty: 'Sedang',
    question: 'Sebuah tabung memiliki jari-jari alas 7 cm dan tinggi 10 cm. Volumenya adalah... (π = 22/7)',
    options: ['770 cm³', '1.440 cm³', '1.540 cm³', '3.080 cm³'],
    answerIndex: 2,
    explanation: 'Volume tabung = π × r² × t = 22/7 × 49 × 10 = 1.540 cm³.'
  },
  {
    id: 'geo-17',
    topic: 'Geometri',
    subtopic: 'segitiga',
    difficulty: 'Sulit',
    question: 'Segitiga siku-siku sama kaki memiliki luas 50 cm². Panjang sisi miringnya adalah...',
    options: ['10 cm', '10√2 cm', '14 cm', '20 cm'],
    answerIndex: 1,
    explanation: '1/2 × s² = 50 → s² = 100 → s = 10 cm. Sisi miring = √(10² + 10²) = 10√2 cm.'
  },
  {
    id: 'geo-18',
    topic: 'Geometri',
    subtopic: 'kesebangunan',
    difficulty: 'Sulit',
    question: 'Tongkat 2 m membentuk bayangan 3 m. Jika pohon membentuk bayangan 15 m, tinggi pohon adalah...',
    options: ['8 m', '10 m', '12 m', '14 m'],
    answerIndex: 1,
    explanation: 'Tinggi pohon = (2 / 3) × 15 = 10 m.'
  },
  {
    id: 'geo-19',
    topic: 'Geometri',
    subtopic: 'bangun ruang',
    difficulty: 'Sulit',
    question: 'Panjang diagonal ruang kubus dengan panjang rusuk 6 cm adalah...',
    options: ['6√2 cm', '6√3 cm', '12 cm', '36 cm'],
    answerIndex: 1,
    explanation: 'Diagonal ruang kubus = r√3 = 6√3 cm.'
  },
  {
    id: 'geo-20',
    topic: 'Geometri',
    subtopic: 'lingkaran',
    difficulty: 'Sulit',
    question: 'Sudut keliling menghadap diameter lingkaran besarnya adalah...',
    options: ['45°', '60°', '90°', '180°'],
    answerIndex: 2,
    explanation: 'Sudut keliling yang menghadap diameter selalu 90° (siku-siku).'
  },
  {
    id: 'geo-21',
    topic: 'Geometri',
    subtopic: 'segiempat',
    difficulty: 'Sulit',
    question: 'Trapesium sama kaki memiliki sisi sejajar 10 cm dan 22 cm, serta tinggi 8 cm. Luasnya adalah...',
    options: ['112 cm²', '128 cm²', '144 cm²', '160 cm²'],
    answerIndex: 1,
    explanation: 'Luas = 1/2 × (10 + 22) × 8 = 1/2 × 32 × 8 = 128 cm².'
  },
  {
    id: 'geo-22',
    topic: 'Geometri',
    subtopic: 'bangun ruang',
    difficulty: 'Sulit',
    question: 'Kerucut berjari-jari 6 cm dan garis pelukis 10 cm. Volume kerucut adalah... (π = 3,14)',
    options: ['301,44 cm³', '376,8 cm³', '452,16 cm³', '602,88 cm³'],
    answerIndex: 0,
    explanation: 't = √(10² - 6²) = 8 cm. V = 1/3 × 3,14 × 36 × 8 = 301,44 cm³.'
  },

  // ==========================================
  // BILANGAN (22 Questions)
  // ==========================================
  {
    id: 'bil-01',
    topic: 'Bilangan',
    subtopic: 'bilangan bulat',
    difficulty: 'Mudah',
    question: 'Hasil dari (-15) + 27 adalah...',
    options: ['-42', '-12', '12', '42'],
    answerIndex: 2,
    explanation: '27 - 15 = 12.'
  },
  {
    id: 'bil-02',
    topic: 'Bilangan',
    subtopic: 'bilangan bulat',
    difficulty: 'Mudah',
    question: 'Hasil dari (-8) × (-6) adalah...',
    options: ['-48', '-14', '14', '48'],
    answerIndex: 3,
    explanation: 'Perkalian dua bilangan negatif menghasilkan positif: (-8) × (-6) = 48.'
  },
  {
    id: 'bil-03',
    topic: 'Bilangan',
    subtopic: 'pecahan',
    difficulty: 'Mudah',
    question: 'Bentuk paling sederhana dari 18/24 adalah...',
    options: ['2/3', '3/4', '4/5', '6/8'],
    answerIndex: 1,
    explanation: 'FPB dari 18 dan 24 adalah 6: 18÷6 / 24÷6 = 3/4.'
  },
  {
    id: 'bil-04',
    topic: 'Bilangan',
    subtopic: 'persen',
    difficulty: 'Mudah',
    question: 'Bentuk persen dari pecahan 3/5 adalah...',
    options: ['30%', '45%', '60%', '75%'],
    answerIndex: 2,
    explanation: '3/5 × 100% = 60%.'
  },
  {
    id: 'bil-05',
    topic: 'Bilangan',
    subtopic: 'pangkat',
    difficulty: 'Mudah',
    question: 'Nilai dari 4³ adalah...',
    options: ['12', '16', '32', '64'],
    answerIndex: 3,
    explanation: '4³ = 4 × 4 × 4 = 64.'
  },
  {
    id: 'bil-06',
    topic: 'Bilangan',
    subtopic: 'akar',
    difficulty: 'Mudah',
    question: 'Nilai dari √196 adalah...',
    options: ['13', '14', '15', '16'],
    answerIndex: 1,
    explanation: '14 × 14 = 196, maka √196 = 14.'
  },
  {
    id: 'bil-07',
    topic: 'Bilangan',
    subtopic: 'desimal',
    difficulty: 'Mudah',
    question: 'Hasil dari 0,75 + 0,6 adalah...',
    options: ['0,81', '1,15', '1,35', '1,50'],
    answerIndex: 2,
    explanation: '0,75 + 0,60 = 1,35.'
  },
  {
    id: 'bil-08',
    topic: 'Bilangan',
    subtopic: 'bilangan bulat',
    difficulty: 'Mudah',
    question: 'Suhu awal -3°C naik 8°C. Suhu akhir adalah...',
    options: ['-11°C', '5°C', '11°C', '13°C'],
    answerIndex: 1,
    explanation: '-3 + 8 = 5°C.'
  },
  {
    id: 'bil-09',
    topic: 'Bilangan',
    subtopic: 'perbandingan',
    difficulty: 'Sedang',
    question: 'Perbandingan umur Andi dan Budi adalah 3 : 5. Jika jumlah umur mereka 32 tahun, umur Budi adalah...',
    options: ['12 tahun', '15 tahun', '20 tahun', '24 tahun'],
    answerIndex: 2,
    explanation: 'Umur Budi = (5 / 8) × 32 = 20 tahun.'
  },
  {
    id: 'bil-10',
    topic: 'Bilangan',
    subtopic: 'pangkat',
    difficulty: 'Sedang',
    question: 'Hasil dari 2⁵ × 2³ ÷ 2⁴ adalah...',
    options: ['2⁴', '2⁶', '2⁸', '2¹⁰'],
    answerIndex: 0,
    explanation: '2^(5 + 3 - 4) = 2⁴ = 16.'
  },
  {
    id: 'bil-11',
    topic: 'Bilangan',
    subtopic: 'akar',
    difficulty: 'Sedang',
    question: 'Bentuk sederhana dari √72 adalah...',
    options: ['4√3', '6√2', '8√2', '9√2'],
    answerIndex: 1,
    explanation: '√72 = √(36 × 2) = 6√2.'
  },
  {
    id: 'bil-12',
    topic: 'Bilangan',
    subtopic: 'persamaan kuadrat',
    difficulty: 'Sedang',
    question: 'Penyelesaian dari persamaan linier 3x - 7 = 14 adalah...',
    options: ['x = 5', 'x = 6', 'x = 7', 'x = 8'],
    answerIndex: 2,
    explanation: '3x = 14 + 7 = 21 → x = 7.'
  },
  {
    id: 'bil-13',
    topic: 'Bilangan',
    subtopic: 'pecahan',
    difficulty: 'Sedang',
    question: 'Hasil dari 2/3 + 3/4 adalah...',
    options: ['5/7', '11/12', '17/12', '19/12'],
    answerIndex: 2,
    explanation: 'KPK = 12: 8/12 + 9/12 = 17/12 = 1 5/12.'
  },
  {
    id: 'bil-14',
    topic: 'Bilangan',
    subtopic: 'perbandingan',
    difficulty: 'Sedang',
    question: 'Sebuah pekerjaan selesai dalam 12 hari oleh 6 pekerja. Jika pekerja menjadi 8 orang, pekerjaan selesai dalam...',
    options: ['8 hari', '9 hari', '10 hari', '11 hari'],
    answerIndex: 1,
    explanation: 'Perbandingan berbalik nilai: (12 × 6) / 8 = 72 / 8 = 9 hari.'
  },
  {
    id: 'bil-15',
    topic: 'Bilangan',
    subtopic: 'persen',
    difficulty: 'Sedang',
    question: 'Baju seharga Rp120.000 mendapat diskon 25%. Harga setelah diskon adalah...',
    options: ['Rp80.000', 'Rp90.000', 'Rp95.000', 'Rp100.000'],
    answerIndex: 1,
    explanation: 'Diskon = 25% × 120.000 = 30.000. Harga = 120.000 - 30.000 = Rp90.000.'
  },
  {
    id: 'bil-16',
    topic: 'Bilangan',
    subtopic: 'bilangan bulat',
    difficulty: 'Sedang',
    question: 'Hasil dari 40 - (-12) ÷ 3 + (-5) × 2 adalah...',
    options: ['26', '34', '38', '44'],
    answerIndex: 1,
    explanation: '(-12) ÷ 3 = -4; (-5) × 2 = -10. 40 - (-4) + (-10) = 40 + 4 - 10 = 34.'
  },
  {
    id: 'bil-17',
    topic: 'Bilangan',
    subtopic: 'pangkat',
    difficulty: 'Sulit',
    question: 'Nilai dari (27)^(2/3) adalah...',
    options: ['3', '6', '9', '18'],
    answerIndex: 2,
    explanation: '27 = 3³, maka (3³)^(2/3) = 3² = 9.'
  },
  {
    id: 'bil-18',
    topic: 'Bilangan',
    subtopic: 'persamaan kuadrat',
    difficulty: 'Sulit',
    question: 'Akar-akar dari persamaan kuadrat x² - 5x + 6 = 0 adalah...',
    options: ['x = 1 atau 6', 'x = 2 atau 3', 'x = -2 atau -3', 'x = -1 atau -6'],
    answerIndex: 1,
    explanation: '(x - 2)(x - 3) = 0 → x = 2 atau x = 3.'
  },
  {
    id: 'bil-19',
    topic: 'Bilangan',
    subtopic: 'akar',
    difficulty: 'Sulit',
    question: 'Hasil dari √50 + √18 - √32 adalah...',
    options: ['2√2', '3√2', '4√2', '5√2'],
    answerIndex: 2,
    explanation: '5√2 + 3√2 - 4√2 = 4√2.'
  },
  {
    id: 'bil-20',
    topic: 'Bilangan',
    subtopic: 'pecahan',
    difficulty: 'Sulit',
    question: 'Hasil dari (3/4 ÷ 1/2) × 2/3 adalah...',
    options: ['1/2', '3/4', '1', '4/3'],
    answerIndex: 2,
    explanation: '(3/4 × 2/1) × 2/3 = 3/2 × 2/3 = 1.'
  },
  {
    id: 'bil-21',
    topic: 'Bilangan',
    subtopic: 'persamaan kuadrat',
    difficulty: 'Sulit',
    question: 'Jika x = 3 merupakan akar dari x² + kx - 15 = 0, nilai k adalah...',
    options: ['-2', '2', '3', '5'],
    answerIndex: 1,
    explanation: '3² + 3k - 15 = 0 → 9 + 3k - 15 = 0 → 3k = 6 → k = 2.'
  },
  {
    id: 'bil-22',
    topic: 'Bilangan',
    subtopic: 'perbandingan',
    difficulty: 'Sulit',
    question: 'Pada peta berskala 1 : 250.000, jarak kota A dan B adalah 6 cm. Jarak sebenarnya adalah...',
    options: ['1,5 km', '15 km', '150 km', '1.500 km'],
    answerIndex: 1,
    explanation: 'Jarak sebenarnya = 6 × 250.000 cm = 1.500.000 cm = 15 km.'
  },

  // ==========================================
  // STATISTIKA (22 Questions)
  // ==========================================
  {
    id: 'sta-01',
    topic: 'Statistika',
    subtopic: 'modus',
    difficulty: 'Mudah',
    question: 'Modus dari data: 4, 7, 5, 7, 8, 9, 7, 6 adalah...',
    options: ['5', '6', '7', '8'],
    answerIndex: 2,
    explanation: 'Nilai 7 muncul paling sering (3 kali).'
  },
  {
    id: 'sta-02',
    topic: 'Statistika',
    subtopic: 'median',
    difficulty: 'Mudah',
    question: 'Median dari data terurut: 3, 5, 7, 8, 9 adalah...',
    options: ['5', '7', '7,5', '8'],
    answerIndex: 1,
    explanation: 'Data ganjil berjumlah 5 nilai, nilai tengahnya adalah suku ke-3 yaitu 7.'
  },
  {
    id: 'sta-03',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Mudah',
    question: 'Rata-rata (mean) dari nilai: 6, 8, 10 adalah...',
    options: ['7', '8', '9', '24'],
    answerIndex: 1,
    explanation: 'Mean = (6 + 8 + 10) / 3 = 24 / 3 = 8.'
  },
  {
    id: 'sta-04',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Mudah',
    question: 'Jangkauan (range) dari data: 12, 18, 5, 25, 9 adalah...',
    options: ['15', '18', '20', '25'],
    answerIndex: 2,
    explanation: 'Jangkauan = Nilai terbesar - Nilai terkecil = 25 - 5 = 20.'
  },
  {
    id: 'sta-05',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Mudah',
    question: 'Nilai ulangan Andi: 7, 8, 9, 8. Rata-rata nilai Andi adalah...',
    options: ['7,5', '8,0', '8,25', '8,5'],
    answerIndex: 1,
    explanation: 'Total = 7 + 8 + 9 + 8 = 32. Mean = 32 / 4 = 8,0.'
  },
  {
    id: 'sta-06',
    topic: 'Statistika',
    subtopic: 'median',
    difficulty: 'Mudah',
    question: 'Median dari data: 6, 4, 8, 2, 10 adalah...',
    options: ['4', '6', '7', '8'],
    answerIndex: 1,
    explanation: 'Urutkan data: 2, 4, 6, 8, 10. Nilai tengah adalah 6.'
  },
  {
    id: 'sta-07',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Mudah',
    question: 'Banyak data yang diamati pada suatu penelitian disebut...',
    options: ['Modus', 'Median', 'Frekuensi', 'Jangkauan'],
    answerIndex: 2,
    explanation: 'Berapa kali suatu data muncul atau total data disebut frekuensi.'
  },
  {
    id: 'sta-08',
    topic: 'Statistika',
    subtopic: 'modus',
    difficulty: 'Mudah',
    question: 'Data warna kesukaan: Merah (5), Biru (8), Hijau (3), Kuning (8). Modusnya adalah...',
    options: ['Biru saja', 'Kuning saja', 'Biru dan Kuning', 'Merah dan Hijau'],
    answerIndex: 2,
    explanation: 'Biru dan Kuning sama-sama memiliki frekuensi tertinggi (bimodal).'
  },
  {
    id: 'sta-09',
    topic: 'Statistika',
    subtopic: 'median',
    difficulty: 'Sedang',
    question: 'Median dari data: 7, 9, 4, 6, 8, 5 adalah...',
    options: ['6,0', '6,5', '7,0', '7,5'],
    answerIndex: 1,
    explanation: 'Urutan: 4, 5, 6, 7, 8, 9. Median = (6 + 7) / 2 = 6,5.'
  },
  {
    id: 'sta-10',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Sedang',
    question: 'Rata-rata dari 5 bilangan adalah 12. Jika ditambah satu bilangan menjadi 13, bilangan tersebut adalah...',
    options: ['15', '16', '17', '18'],
    answerIndex: 3,
    explanation: 'Total awal = 5 × 12 = 60. Total baru = 6 × 13 = 78. Nilai baru = 78 - 60 = 18.'
  },
  {
    id: 'sta-11',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Sedang',
    question: 'Rata-rata ulangan 9 siswa adalah 70. Jika nilai Doni digabung rata-rata menjadi 72. Nilai Doni adalah...',
    options: ['80', '85', '90', '92'],
    answerIndex: 2,
    explanation: 'Total 10 siswa = 10 × 72 = 720. Total 9 siswa = 630. Nilai Doni = 720 - 630 = 90.'
  },
  {
    id: 'sta-12',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sedang',
    question: 'Data terurut: 3, 5, 6, 7, 8, 10, 12. Kuartil bawah (Q1) adalah...',
    options: ['3', '5', '6', '7'],
    answerIndex: 1,
    explanation: 'Median (Q2) = 7. Bagian bawah: 3, 5, 6, sehingga Q1 = 5.'
  },
  {
    id: 'sta-13',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sedang',
    question: 'Data terurut: 2, 4, 5, 7, 9, 11, 14. Kuartil atas (Q3) adalah...',
    options: ['9', '10', '11', '14'],
    answerIndex: 2,
    explanation: 'Median (Q2) = 7. Bagian atas: 9, 11, 14, sehingga Q3 = 11.'
  },
  {
    id: 'sta-14',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Sedang',
    question: 'Dalam tabel frekuensi: Nilai 6 (3 anak), Nilai 7 (5 anak), Nilai 8 (2 anak). Rata-ratanya adalah...',
    options: ['6,7', '6,9', '7,0', '7,2'],
    answerIndex: 1,
    explanation: 'Total nilai = (6×3) + (7×5) + (8×2) = 18 + 35 + 16 = 69. Total anak = 10. Mean = 6,9.'
  },
  {
    id: 'sta-15',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sedang',
    question: 'Jika Q1 = 15 dan Q3 = 27, maka jangkauan interkuartil (QR) adalah...',
    options: ['6', '12', '18', '21'],
    answerIndex: 1,
    explanation: 'QR = Q3 - Q1 = 27 - 15 = 12.'
  },
  {
    id: 'sta-16',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sedang',
    question: 'Diagram lingkaran menunjukkan hobi basket 90° dari 360°. Jika total ada 40 siswa, penyuka basket adalah...',
    options: ['8 siswa', '10 siswa', '12 siswa', '15 siswa'],
    answerIndex: 1,
    explanation: '(90° / 360°) × 40 = 1/4 × 40 = 10 siswa.'
  },
  {
    id: 'sta-17',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Sulit',
    question: 'Rata-rata tinggi 15 siswa putri adalah 158 cm, dan 10 siswa putra adalah 168 cm. Rata-rata gabungan adalah...',
    options: ['161 cm', '162 cm', '163 cm', '164 cm'],
    answerIndex: 1,
    explanation: 'Total = (15 × 158) + (10 × 168) = 2370 + 1680 = 4050. Mean = 4050 / 25 = 162 cm.'
  },
  {
    id: 'sta-18',
    topic: 'Statistika',
    subtopic: 'median',
    difficulty: 'Sulit',
    question: 'Nilai: 5, 6, 7, 8, 9 dengan frekuensi berturut-turut: 4, 6, 8, 5, 3 (total 26). Median terletak pada nilai...',
    options: ['6', '7', '7,5', '8'],
    answerIndex: 1,
    explanation: 'Data ke-13 dan ke-14 berada di frekuensi kumulatif nilai 7 (frek kumulatif: 4, 10, 18), jadi median = 7.'
  },
  {
    id: 'sta-19',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sulit',
    question: 'Kuartil bawah Q1 = 20 dan kuartil atas Q3 = 32. Nilai simpangan kuartil (Qd) adalah...',
    options: ['6', '8', '12', '16'],
    answerIndex: 0,
    explanation: 'Simpangan kuartil Qd = 1/2 × (Q3 - Q1) = 1/2 × (32 - 20) = 6.'
  },
  {
    id: 'sta-20',
    topic: 'Statistika',
    subtopic: 'mean',
    difficulty: 'Sulit',
    question: 'Rata-rata 4 ulangan Rina adalah 82. Berapakah nilai minimal pada ulangan ke-5 agar rata-ratanya menjadi minimal 85?',
    options: ['92', '95', '97', '98'],
    answerIndex: 2,
    explanation: 'Target total = 5 × 85 = 425. Total 4 ulangan = 4 × 82 = 328. Nilai ke-5 = 425 - 328 = 97.'
  },
  {
    id: 'sta-21',
    topic: 'Statistika',
    subtopic: 'distribusi',
    difficulty: 'Sulit',
    question: 'Dari 50 data, 20% mendapat nilai 90, 40% mendapat 80, sisanya 70. Rata-rata keseluruhan data adalah...',
    options: ['76', '78', '80', '82'],
    answerIndex: 1,
    explanation: 'Mean = (0,2 × 90) + (0,4 × 80) + (0,4 × 70) = 18 + 32 + 28 = 78.'
  },
  {
    id: 'sta-22',
    topic: 'Statistika',
    subtopic: 'modus',
    difficulty: 'Sulit',
    question: 'Data x, 6, 8, 4, 9, 8 memiliki rata-rata 7. Modus dari data tersebut adalah...',
    options: ['6', '7', '8', '9'],
    answerIndex: 2,
    explanation: 'Total = 6 × 7 = 42. (x + 6 + 8 + 4 + 9 + 8) = 35 + x = 42 → x = 7. Angka 8 muncul dua kali, jadi modus = 8.'
  }
];

export function getQuestionById(id: string): MathQuestion {
  const found = QUESTION_BANK.find(q => q.id === id);
  if (found) return found;
  const generated = getGeneratedQuestionById(id);
  if (generated) return generated;
  throw new Error(`Question ID not found: ${id}`);
}

export function filterQuestions(topic: string, difficulty?: string): MathQuestion[] {
  const validTopic = topic === 'Campuran'
    || topic === 'Geometri'
    || topic === 'Bilangan'
    || topic === 'Statistika';
  if (!validTopic) {
    throw new Error(`Unknown question topic: ${topic}`);
  }

  if (difficulty && difficulty !== 'Mudah' && difficulty !== 'Sedang' && difficulty !== 'Sulit') {
    throw new Error(`Unknown question difficulty: ${difficulty}`);
  }

  const validDifficulty = difficulty === 'Mudah' || difficulty === 'Sedang' || difficulty === 'Sulit'
    ? difficulty
    : undefined;
  const staticList = QUESTION_BANK.filter(question =>
    (topic === 'Campuran' || question.topic === topic)
    && (!validDifficulty || question.difficulty === validDifficulty)
  );

  if (!validDifficulty) {
    return staticList;
  }

  const topics: Topic[] = topic === 'Campuran'
    ? ['Geometri', 'Bilangan', 'Statistika']
    : [topic as Topic];
  const generated = topics.flatMap(questionTopic =>
    generateQuestionPool(questionTopic, validDifficulty, topic === 'Campuran' ? 20 : 56)
  );

  const list = [...staticList, ...generated].filter(validateQuestion);
  if (list.length === 0) {
    throw new Error(`No valid questions available for topic ${topic} and difficulty ${validDifficulty}`);
  }

  // Never pad the pool by repeating content: each question identity must be distinct.
  const uniqueContent = new Set(list.map(question => questionKey(question)));
  if (uniqueContent.size < MIN_RUNTIME_QUESTION_POOL) {
    throw new Error(
      `Question pool for topic ${topic} and difficulty ${validDifficulty} only has `
      + `${uniqueContent.size} unique questions; at least ${MIN_RUNTIME_QUESTION_POOL} are required.`,
    );
  }

  return list;
}
