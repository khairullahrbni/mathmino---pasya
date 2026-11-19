import React from 'react';

export const PLAYER_COLORS = ['#FACC15', '#22D3EE', '#F472B6', '#34D399'];

const HAIR_STYLES = [
  'M13 22c0-7 5-12 11-12s11 5 11 12v2H13z',
  'M12 22c0-8 5-13 12-13s12 5 12 13l-4-3-3-5-5 4-7 1z',
  'M12 22c0-7 4-12 12-12s12 5 12 12h-4l-3-5-6 3-6-1z',
  'M12 22c0-8 5-13 12-13s12 5 12 13l-5-4-2-5-5 3-7-1z',
  'M12 22c0-7 5-12 12-12s12 5 12 12h-5l-2-4-6 3-7-1z',
  'M12 22c0-8 5-13 12-13s12 5 12 13l-4-3-4-5-4 4-8 1z',
  'M12 22c0-7 5-12 12-12s12 5 12 12l-6-4-2-5-5 3-7-1z',
  'M12 22c0-8 5-13 12-13s12 5 12 13h-5l-3-5-5 4-7-2z',
];

interface PlayerAvatarProps {
  playerIndex: number;
  character: number;
  size?: number;
  className?: string;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  playerIndex,
  character,
  size = 44,
  className = '',
}) => {
  const variant = ((character % HAIR_STYLES.length) + HAIR_STYLES.length) % HAIR_STYLES.length;

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={`player-avatar ${className}`}
      role="img"
      aria-label={`Avatar pemain ${playerIndex + 1}`}
    >
      <circle cx="24" cy="24" r="22" fill={PLAYER_COLORS[playerIndex % PLAYER_COLORS.length]} />
      <path d="M10 45c1-8 6-12 14-12s13 4 14 12" fill="#0F2A6B" opacity="0.82" />
      <path d="M14 23c0-8 4-12 10-12s10 4 10 12v6c0 6-4 10-10 10s-10-4-10-10v-6Z" fill="#F8FAFC" />
      <path d={HAIR_STYLES[variant]} fill="#0F2A6B" />
      {variant === 2 || variant === 6 ? (
        <>
          <circle cx="20" cy="26" r="3.2" fill="none" stroke="#0F2A6B" strokeWidth="1.4" />
          <circle cx="28" cy="26" r="3.2" fill="none" stroke="#0F2A6B" strokeWidth="1.4" />
          <path d="M23.2 26h1.6" stroke="#0F2A6B" strokeWidth="1.4" />
        </>
      ) : (
        <>
          <circle cx="20" cy="26" r="1.2" fill="#0F2A6B" />
          <circle cx="28" cy="26" r="1.2" fill="#0F2A6B" />
        </>
      )}
      <path d="M21 31c1.7 1.5 4.3 1.5 6 0" fill="none" stroke="#0F2A6B" strokeWidth="1.5" strokeLinecap="round" />
      {variant === 1 || variant === 5 ? <circle cx="35" cy="15" r="4" fill="#F8FAFC" stroke="#0F2A6B" strokeWidth="1.2" /> : null}
      {variant === 3 || variant === 7 ? <path d="m12 15 4-5 3 6" fill="#F472B6" stroke="#0F2A6B" strokeWidth="1" /> : null}
    </svg>
  );
};
