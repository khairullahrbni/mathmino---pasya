import React, { useEffect, useRef } from 'react';

const DECORATIONS = [
  { value: 'π', top: '12%', left: '9%' },
  { value: '∑', top: '19%', left: '76%' },
  { value: '√', top: '73%', left: '13%' },
  { value: '+', top: '47%', left: '91%' },
  { value: '÷', top: '84%', left: '68%' },
  { value: '%', top: '38%', left: '28%' },
  { value: '△', top: '58%', left: '72%' },
  { value: '○', top: '28%', left: '48%' },
  { value: '□', top: '88%', left: '37%' },
  { value: 'π', top: '8%', left: '57%' },
  { value: '∑', top: '64%', left: '4%' },
  { value: '√', top: '44%', left: '62%' },
  { value: '◇', top: '16%', left: '91%' },
  { value: '○', top: '79%', left: '88%' },
  { shape: 'cube', top: '32%', left: '83%' },
  { shape: 'pyramid', top: '68%', left: '51%' },
];

export const AppBackground: React.FC = () => {
  const mathLayer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) return;

    const handlePointerMove = (event: PointerEvent) => {
      const layer = mathLayer.current;
      if (!layer) return;

      const x = (event.clientX / window.innerWidth - 0.5) * 10;
      const y = (event.clientY / window.innerHeight - 0.5) * 8;
      layer.style.setProperty('--background-parallax-x', `${x}px`);
      layer.style.setProperty('--background-parallax-y', `${y}px`);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  return (
    <div className="app-background" aria-hidden="true">
      <div className="app-background-math" ref={mathLayer}>
        {DECORATIONS.map((decoration, index) => (
          <span
            key={`${decoration.value ?? decoration.shape}-${decoration.top}-${decoration.left}`}
            className="app-background-symbol"
            style={{
              top: decoration.top,
              left: decoration.left,
              animationDelay: `${index * -1.4}s`,
            }}
          >
            {decoration.shape === 'cube' ? (
              <svg className="app-background-shape" viewBox="0 0 24 28">
                <path d="m12 3 9 5.5-9 5.5-9-5.5L12 3Z M3 8.5v11L12 25l9-5.5v-11M12 14v11" />
              </svg>
            ) : decoration.shape === 'pyramid' ? (
              <svg className="app-background-shape" viewBox="0 0 24 28">
                <path d="m12 3 10 21H2L12 3Z M12 3l2 21M12 3 8 24" />
              </svg>
            ) : (
              decoration.value
            )}
          </span>
        ))}
      </div>
    </div>
  );
};
