import React, { useState, useEffect, useRef } from 'react';
import { ChartNoAxesColumn, CircleCheck, CircleX, Hash, Shapes, Timer } from 'lucide-react';
import { ActiveQuestionContext } from '../types';
import { DominoMascot } from './props/DominoMascot';
import { playGameSound } from './props/audioSystem';
import { DominoSymbolIcon } from './DominoSymbolIcon';

interface QuestionModalProps {
  context: ActiveQuestionContext;
  comboCount: number;
  answerResult: {
    isCorrect: boolean;
    timeout: boolean;
    explanation: string;
    selectedIndex: number | null;
  } | null;
  onSubmitAnswer: (index: number, elapsedSeconds: number) => void;
}

export const QuestionModal: React.FC<QuestionModalProps> = ({
  context,
  comboCount,
  answerResult,
  onSubmitAnswer,
}) => {
  const { tile, question, matchedHalf, matchedSymbol, shuffledOptions, correctShuffledIndex } = context;

  const startTimeRef = useRef<number>(Date.now());
  const choiceMadeRef = useRef(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  const isAnswered = answerResult !== null || selectedOption !== null;

  useEffect(() => {
    choiceMadeRef.current = false;
    setSelectedOption(null);
    startTimeRef.current = Date.now();
  }, [context]);

  const handleChoose = (idx: number) => {
    if (isAnswered || choiceMadeRef.current) return;
    choiceMadeRef.current = true;
    setSelectedOption(idx);
    playGameSound('answerSelect');
    const elapsed = Math.round((Date.now() - startTimeRef.current) / 1000);
    onSubmitAnswer(idx, elapsed);
  };

  // Keyboard accessibility (A-D, 1-4)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnswered) return;
      const key = e.key.toUpperCase();
      if (key === 'A' || key === '1') handleChoose(0);
      else if (key === 'B' || key === '2') handleChoose(1);
      else if (key === 'C' || key === '3') handleChoose(2);
      else if (key === 'D' || key === '4') handleChoose(3);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAnswered]);

  const optionLabels = ['A', 'B', 'C', 'D'];
  const mascotMood = answerResult === null ? 'thinking' : answerResult.isCorrect ? 'happy' : 'sad';

  const renderHalf = (half: 'left' | 'right') => {
    const matched = matchedHalf === half;
    return (
      <div className={`qm-half qm-half--${half}${matched ? ' is-matched' : ''}`}>
        <DominoSymbolIcon symbol={half === 'left' ? tile.leftSymbol : tile.rightSymbol} size={22} highlighted={matched} />
        {matched && <span className="qm-key">Kunci</span>}
      </div>
    );
  };

  return (
    <div className="question-modal-overlay pointer-events-auto flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in select-none">
      <div className="qm-card">
        <div className={`question-tile-feedback qm-link ${answerResult && !answerResult.isCorrect ? 'question-tile-fail' : answerResult?.isCorrect ? 'question-tile-land' : ''}`}>
          <div className="qm-link-top">
            <div className="qm-topic">
              <span className="qm-topic-icon">
                {question.topic === 'Geometri' && <Shapes size={15} />}
                {question.topic === 'Bilangan' && <Hash size={15} />}
                {question.topic === 'Statistika' && <ChartNoAxesColumn size={15} />}
              </span>
              <span>{question.topic}</span>
            </div>
            <div className="qm-match">
              <span className="qm-match-symbols">
                <DominoSymbolIcon symbol={matchedSymbol} size={17} />
                <span>=</span>
                <DominoSymbolIcon symbol={matchedSymbol} size={17} />
              </span>
              <span>Pas!</span>
            </div>
          </div>
          <div className="qm-tile">
            {renderHalf('left')}
            <div className="qm-tile-divider" />
            {renderHalf('right')}
          </div>
        </div>

        <div className="qm-heading">
          <div className="qm-heading-text">
            <span className="qm-title">Tantangan Domino</span>
            <span className="qm-subtopic">{question.subtopic}</span>
          </div>
          <div className="qm-heading-tools">
            <DominoMascot mood={mascotMood} size={34} />
          </div>
        </div>

        <div className="qm-question">
          <h3>{question.question}</h3>
        </div>

        <div className="qm-options">
          {shuffledOptions.map((opt, idx) => {
            const isSelected = selectedOption === idx || answerResult?.selectedIndex === idx;
            const isCorrectAnswer = idx === correctShuffledIndex;
            let stateClass = '';
            if (answerResult) {
              if (isCorrectAnswer) stateClass = ' is-correct';
              else if (isSelected && !answerResult.isCorrect) stateClass = ' is-wrong';
              else stateClass = ' is-dim';
            } else if (isSelected) {
              stateClass = ' is-picked';
            }
            return (
              <button key={idx} type="button" onClick={() => handleChoose(idx)} disabled={isAnswered} className={`qm-option${stateClass}`}>
                <span className="qm-option-label">{optionLabels[idx]}</span>
                <span className="qm-option-text">{opt}</span>
                {answerResult && isCorrectAnswer && <CircleCheck className="qm-option-icon" size={21} aria-hidden="true" />}
                {answerResult && isSelected && !answerResult.isCorrect && <CircleX className="qm-option-icon" size={21} aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        {answerResult && (
          <div className={`qm-feedback animate-fade-in ${answerResult.isCorrect ? 'is-correct' : 'is-wrong'}`}>
            <div className="qm-feedback-icon">
              {answerResult.isCorrect ? <CircleCheck size={22} /> : answerResult.timeout ? <Timer size={22} /> : <CircleX size={22} />}
            </div>
            <div className="qm-feedback-body">
              <div className="qm-feedback-title">
                <span>{answerResult.isCorrect ? 'Benar! +10' : answerResult.timeout ? 'Waktu habis!' : 'Kurang tepat'}</span>
                {answerResult.isCorrect && comboCount >= 2 && <span className="combo-badge-static">COMBO x{comboCount}</span>}
              </div>
              <span className="qm-feedback-text">{answerResult.explanation}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
