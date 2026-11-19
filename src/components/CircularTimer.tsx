import React, { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { playGameSound } from './props/audioSystem';

interface CircularTimerProps {
  durationSeconds: number;
  onTimeout: (elapsedSeconds: number) => void;
  isPaused?: boolean;
}

export const CircularTimer: React.FC<CircularTimerProps> = ({
  durationSeconds,
  onTimeout,
  isPaused = false,
}) => {
  const [timeLeft, setTimeLeft] = useState(durationSeconds);
  const lastTick = useRef<number | null>(null);
  const timeoutNotified = useRef(false);

  useEffect(() => {
    setTimeLeft(durationSeconds);
    lastTick.current = null;
    timeoutNotified.current = false;
  }, [durationSeconds]);

  useEffect(() => {
    if (isPaused || timeLeft <= 0 || timeLeft > 5 || lastTick.current === timeLeft) return;
    lastTick.current = timeLeft;
    playGameSound('tick');
  }, [isPaused, timeLeft]);

  useEffect(() => {
    if (isPaused) return;

    if (timeLeft <= 0) {
      if (!timeoutNotified.current) {
        timeoutNotified.current = true;
        playGameSound('tick');
        onTimeout(durationSeconds);
      }
      return;
    }

    const interval = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timeLeft, isPaused, durationSeconds, onTimeout]);

  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (timeLeft / durationSeconds) * circumference;

  const isCritical = timeLeft <= 5;
  const timeRatio = Math.max(0, Math.min(1, timeLeft / durationSeconds));
  const topSandWidth = 5 + timeRatio * 9;
  const topSandTip = 10 + (1 - timeRatio) * 8;
  const bottomSandWidth = (1 - timeRatio) * 12;
  const bottomSandTip = 34 - (1 - timeRatio) * 7;

  return (
    <div
      role="timer"
      aria-label={timeLeft === 0 ? 'Waktu habis, 0 detik' : `Waktu tersisa ${timeLeft} detik`}
      className={`relative w-12 h-12 flex items-center justify-center flex-shrink-0 transition-transform ${
        isCritical ? 'timer-critical scale-110' : ''
      }`}
    >
      <svg className="w-12 h-12 -rotate-90 transform" viewBox="0 0 44 44">
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="transparent"
          stroke="#E2E8F0"
          strokeWidth="4"
        />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="transparent"
          stroke={isCritical ? '#EF4444' : '#FACC15'}
          strokeWidth={isCritical ? 4.5 : 4}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={`timer-ring transition-all ${isCritical ? 'duration-300' : 'duration-1000'} ease-linear`}
        />
      </svg>
      <svg className="timer-hourglass absolute inset-0 m-auto w-7 h-8" viewBox="0 0 44 44" aria-hidden="true">
        <path d="M12 6h20M12 38h20M14 8c0 7 4 10 8 14-4 4-8 7-8 14m16-28c0 7-4 10-8 14 4 4 8 7 8 14" fill="none" stroke="#EFF6FF" strokeWidth="2.2" strokeLinecap="round" />
        <path
          className="timer-sand"
          d={`M${22 - topSandWidth / 2} 18L22 ${topSandTip} ${22 + topSandWidth / 2} 18Z`}
          fill={isCritical ? '#EF4444' : '#FACC15'}
        />
        <path
          className="timer-sand"
          d={`M${22 - bottomSandWidth / 2} 34L22 ${bottomSandTip} ${22 + bottomSandWidth / 2} 34Z`}
          fill="#FACC15"
        />
        <path d="M22 20v6" stroke="#FACC15" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-extrabold text-sm text-[#00164E] tabular-nums">
        {timeLeft === 0 ? (
          <span className="timer-zero rounded-full bg-rose-700 px-1 shadow-sm"><Timer size={10} aria-hidden="true" /><b>0</b></span>
        ) : (
          <span className="rounded-full bg-[#1E3A8A] px-1 shadow-sm">{timeLeft}</span>
        )}
      </div>
    </div>
  );
};
