import React, { useEffect, useRef } from 'react';

const SHAPES = [
  { name: 'kubus', className: 'math-shape--cube', path: <><path d="m12 7 10 5.5-10 5.5-10-5.5L12 7Z" /><path d="M2 12.5V23l10 5V18" /><path d="M22 12.5V23l-10 5" /><path d="M12 7v11" /></> },
  { name: 'piramida', className: 'math-shape--pyramid', path: <><path d="m12 3 10 20H2L12 3Z" /><path d="m12 3 2 20M12 3 8 23" /></> },
  { name: 'bola', className: 'math-shape--sphere', path: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9M12 3c-3 3-4 6-4 9s1 6 4 9" /></> },
  { name: 'silinder', className: 'math-shape--cylinder', path: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6" /><path d="M4 18c0 1.7 3.6 3 8 3s8-1.3 8-3" /></> },
  { name: 'prisma', className: 'math-shape--prism', path: <><path d="m3 8 8-4 8 4v12l-8 4-8-4V8Z" /><path d="m3 8 8 4 8-4m-8 4v12" /></> },
  { name: 'pi', className: 'math-shape--pi', path: <><path d="M4 8h17M9 8l-2 12m8-12-1 9c-.2 2 1 3 3 3h1" /><circle cx="5" cy="21" r="1" fill="currentColor" /></> },
];

export const FloatingMathShapes: React.FC = () => {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (!layer.current) return;
      const x = (event.clientX / window.innerWidth - 0.5) * 14;
      const y = (event.clientY / window.innerHeight - 0.5) * 10;
      layer.current.style.setProperty('--math-parallax-x', `${x}px`);
      layer.current.style.setProperty('--math-parallax-y', `${y}px`);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  return (
    <div className="floating-math-shapes" aria-hidden="true" ref={layer}>
      {SHAPES.map((shape, index) => (
        <div key={shape.name} className={`math-shape ${shape.className}`} style={{ animationDelay: `${index * -1.7}s` }}>
          <svg viewBox="0 0 24 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            {shape.path}
          </svg>
        </div>
      ))}
    </div>
  );
};
