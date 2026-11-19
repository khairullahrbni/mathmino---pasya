import React from 'react';

const TOKEN_COLORS = ['var(--player-1)', 'var(--player-2)', 'var(--player-3)', 'var(--player-4)'];

interface PlayerTokenProps {
  playerId: number;
  label?: string;
  size?: number;
  className?: string;
}

export const PlayerToken: React.FC<PlayerTokenProps> = ({
  playerId,
  label = `P${playerId}`,
  size = 32,
  className = '',
}) => {
  const variant = (playerId - 1) % 4;
  const color = TOKEN_COLORS[variant];

  return (
    <svg
      role="img"
      aria-label={`Bidak ${label}`}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={`player-token flex-shrink-0 ${className}`}
      style={{ color }}
    >
      <ellipse cx="24" cy="43" rx="15" ry="3" fill="#1E3A8A" opacity="0.16" />
      {variant === 0 && (
        <>
          <path d="M13 39c1-6 4-9 8-11l2-2-3-4a8 8 0 1 1 8 0l-3 4 2 2c5 2 8 5 9 11 0 2-2 3-4 3H17c-3 0-5-1-4-3Z" fill={color} />
          <path d="M17 37c1-4 3-6 7-8m7 8c-1-4-3-6-7-8" fill="none" stroke="#DBEAFE" strokeWidth="1.5" opacity="0.8" />
        </>
      )}
      {variant === 1 && (
        <>
          <path d="M24 4 41 11v13c0 10-7 16-17 20C14 40 7 34 7 24V11L24 4Z" fill={color} />
          <path d="m24 10 11 4.5v9c0 6.5-4.3 10.8-11 13.9-6.7-3.1-11-7.4-11-13.9v-9L24 10Z" fill="none" stroke="#DBEAFE" strokeWidth="2" opacity="0.9" />
        </>
      )}
      {variant === 2 && (
        <>
          <path d="M24 3 29 13l11-1-5 10 8 7-11 2-3 11-7-8-10 5 2-11-10-5 10-5-1-11 10 6 9-7Z" fill={color} />
          <path d="m24 11 3.5 7.1 7.8.7-5.8 5.3 1.6 7.7-7.1-3.8-7.1 3.8 1.5-7.7-5.7-5.3 7.8-.7L24 11Z" fill="#DBEAFE" opacity="0.28" />
        </>
      )}
      {variant === 3 && (
        <>
          <path d="M24 3 44 24 24 45 4 24 24 3Z" fill={color} />
          <path d="M24 9 38 24 24 39 10 24 24 9Z" fill="none" stroke="#DBEAFE" strokeWidth="2.2" opacity="0.88" />
        </>
      )}
      <path d="M14 12c4-5 12-7 19-4" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      <text x="24" y="29" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="900" fontFamily="ui-sans-serif,system-ui,sans-serif">
        {label}
      </text>
    </svg>
  );
};
