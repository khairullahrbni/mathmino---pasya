import React, { useEffect, useRef, useState } from 'react';

export type MascotMood = 'idle' | 'thinking' | 'happy' | 'sad' | 'cheering';

interface DominoMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
  interactive?: boolean;
}

const MOOD_LABELS: Record<MascotMood, string> = {
  idle: 'Maskot domino',
  thinking: 'Maskot sedang berpikir',
  happy: 'Maskot senang',
  sad: 'Maskot kecewa',
  cheering: 'Maskot merayakan kemenangan',
};

export const DominoMascot: React.FC<DominoMascotProps> = ({
  mood = 'idle',
  size = 64,
  className = '',
  interactive = false,
}) => (
  <MascotSvg mood={mood} size={size} className={className} interactive={interactive} />
);

const MascotSvg: React.FC<DominoMascotProps> = ({
  mood = 'idle',
  size = 64,
  className = '',
  interactive = false,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [eyePosition, setEyePosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!interactive) return;

    const followPointer = (event: PointerEvent) => {
      const bounds = svgRef.current?.getBoundingClientRect();
      if (!bounds) return;

      const horizontal = (event.clientX - (bounds.left + bounds.width / 2)) / bounds.width;
      const vertical = (event.clientY - (bounds.top + bounds.height / 2)) / bounds.height;
      setEyePosition({
        x: Math.max(-1.2, Math.min(1.2, horizontal * 2.4)),
        y: Math.max(-1, Math.min(1, vertical * 2)),
      });
    };

    window.addEventListener('pointermove', followPointer, { passive: true });
    return () => window.removeEventListener('pointermove', followPointer);
  }, [interactive]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={MOOD_LABELS[mood]}
      viewBox="0 0 88 100"
      width={size}
      height={size * (100 / 88)}
      className={`domino-mascot domino-mascot--${mood} ${className}`}
    >
    <ellipse cx="44" cy="94" rx="22" ry="4" fill="#1E3A8A" opacity="0.16" />
    <path
      className="mascot-arm mascot-arm--left"
      d={mood === 'cheering' ? 'M24 61 12 46 7 34' : 'M25 59 14 68 8 61'}
      fill="none"
      stroke="#1E3A8A"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      className="mascot-arm mascot-arm--right"
      d={mood === 'cheering' ? 'M64 61 76 46 81 34' : 'M63 59 74 68 80 61'}
      fill="none"
      stroke="#2563EB"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x="20" y="17" width="48" height="70" rx="14" fill="#2563EB" />
    <path d="M24 31c0-6 5-11 11-11h18c6 0 11 5 11 11v18H24V31Z" fill="#1E3A8A" opacity="0.5" />
    <path d="M24 52h40" stroke="#DBEAFE" strokeWidth="2" opacity="0.78" />
    <circle cx="37" cy="38" r="3.4" fill="#F8FAFC" />
    <circle cx="52" cy="38" r="3.4" fill="#F8FAFC" />
    <circle
    cx={eyePosition.x + (mood === 'thinking' ? 39 : 37)}
    cy={eyePosition.y + (mood === 'thinking' ? 37 : 38)}
      r="1.5"
    fill="#0F2A6B"
    />
    <circle
    cx={eyePosition.x + (mood === 'thinking' ? 54 : 52)}
    cy={eyePosition.y + (mood === 'thinking' ? 37 : 38)}
      r="1.5"
    fill="#0F2A6B"
    />
    {interactive && (
    <>
      <ellipse cx="37" cy="38" rx="4.1" ry="3.6" fill="#2563EB" className="home-mascot-blink" />
      <ellipse cx="52" cy="38" rx="4.1" ry="3.6" fill="#2563EB" className="home-mascot-blink" />
    </>
    )}
    {mood === 'happy' || mood === 'cheering' ? (
      <path d="M36 61c4 7 13 7 17 0" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
    ) : mood === 'sad' ? (
      <path d="M36 68c4-7 13-7 17 0" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
    ) : mood === 'thinking' ? (
      <path d="M39 64h10" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
    ) : (
      <path d="M39 64c3 2 7 2 10 0" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
    )}
    <path d="M34 87v5m20-5v5" stroke="#1E3A8A" strokeWidth="6" strokeLinecap="round" />
    <circle cx="11" cy="29" r="3" fill="#FACC15" className={mood === 'cheering' ? 'mascot-sparkle' : 'hidden'} />
    <circle cx="78" cy="28" r="2.5" fill="#FACC15" className={mood === 'cheering' ? 'mascot-sparkle mascot-sparkle--delay' : 'hidden'} />
    </svg>
  );
};
