import React from 'react';
import { DominoSymbol } from '../types';

export interface SymbolShapeProps {
  size?: number | string;
  className?: string;
  highlighted?: boolean;
}

interface SymbolSvgProps extends SymbolShapeProps {
  tint: string;
  children: React.ReactNode;
}

const SymbolSvg: React.FC<SymbolSvgProps> = ({
  size = 22,
  className = '',
  highlighted = false,
  tint,
  children,
}) => {
  const dimension = typeof size === 'number' ? `${size}px` : size;

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ width: dimension, height: dimension, color: tint }}
      className={`domino-symbol ${highlighted ? 'domino-symbol-highlighted' : ''} ${className}`}
    >
      {children}
    </svg>
  );
};

export const TriangleSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-triangle)" {...props}>
    <path d="M12 3.4c.8 0 1.3.5 1.7 1.2l7.1 13.1c.7 1.3.1 2.8-1.5 2.8H4.7c-1.6 0-2.2-1.5-1.5-2.8l7.1-13.1c.4-.7.9-1.2 1.7-1.2Z" />
  </SymbolSvg>
);

export const CircleSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-circle)" {...props}>
    <circle cx="12" cy="12" r="8.3" />
  </SymbolSvg>
);

export const SquareSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-square)" {...props}>
    <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3.4" />
  </SymbolSvg>
);

export const StarSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-star)" {...props}>
    <path d="m12 2.9 2.5 5.2 5.8.8-4.2 4.1 1 5.8-5.1-2.7-5.1 2.7 1-5.8-4.2-4.1 5.8-.8L12 2.9Z" />
  </SymbolSvg>
);

export const DiamondSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-diamond)" {...props}>
    <path d="M10.3 3.8c.9-.9 2.5-.9 3.4 0l6.5 6.5c.9.9.9 2.5 0 3.4l-6.5 6.5c-.9.9-2.5.9-3.4 0l-6.5-6.5c-.9-.9-.9-2.5 0-3.4l6.5-6.5Z" />
  </SymbolSvg>
);

export const HeartSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-heart)" {...props}>
    <path d="M12 20.2 4.4 12.8a5 5 0 0 1 7.1-7.1l.5.6.5-.6a5 5 0 0 1 7.1 7.1L12 20.2Z" />
  </SymbolSvg>
);

export const CrossSymbol: React.FC<SymbolShapeProps> = props => (
  <SymbolSvg tint="var(--symbol-cross)" {...props}>
    <path d="M9.2 3.5h5.6v5.7h5.7v5.6h-5.7v5.7H9.2v-5.7H3.5V9.2h5.7V3.5Z" />
  </SymbolSvg>
);

const SYMBOL_COMPONENTS: Record<DominoSymbol, React.FC<SymbolShapeProps>> = {
  '▲': TriangleSymbol,
  '●': CircleSymbol,
  '■': SquareSymbol,
  '★': StarSymbol,
  '◆': DiamondSymbol,
  '♥': HeartSymbol,
  '✚': CrossSymbol,
};

interface SymbolIconProps extends SymbolShapeProps {
  symbol: DominoSymbol;
}

export const DominoSymbolIcon: React.FC<SymbolIconProps> = ({ symbol, ...props }) => {
  const SymbolComponent = SYMBOL_COMPONENTS[symbol];
  return <SymbolComponent {...props} />;
};
