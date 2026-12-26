import React from 'react';

interface KakashiAvatarProps {
  mode?: 'auto' | 'coach';
  size?: number;
}

/**
 * Self-contained stylized vector illustration of Hatake Kakashi
 * (silver spiky hair, tilted Konoha headband, dark mask, Jonin vest).
 */
export const KakashiAvatar: React.FC<KakashiAvatarProps> = ({
  mode = 'coach',
  size = 86,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] select-none shrink-0"
      aria-label="Hatake Kakashi Guide"
    >
      {/* Subtle Chakra Aura Ring */}
      <circle
        cx="60"
        cy="60"
        r="56"
        fill="#0f172a"
        stroke={mode === 'auto' ? '#38bdf8' : '#fbbf24'}
        strokeWidth="2.5"
      />
      <circle
        cx="60"
        cy="60"
        r="51"
        stroke={mode === 'auto' ? '#0284c7' : '#d97706'}
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.7"
      />

      {/* Jonin Flak Vest & Collar */}
      <path
        d="M22 108 C24 88, 38 82, 60 82 C82 82, 96 88, 98 108 Z"
        fill="#365314"
        stroke="#1a2e05"
        strokeWidth="1.5"
      />
      <path
        d="M36 84 L46 98 L60 94 L74 98 L84 84 L78 78 L42 78 Z"
        fill="#4d7c0f"
        stroke="#1a2e05"
        strokeWidth="1.2"
      />
      {/* Red Uzumaki swirl shoulder patch hint */}
      <circle cx="32" cy="96" r="4" fill="#dc2626" opacity="0.85" />

      {/* Neck / Mask base */}
      <rect x="48" y="68" width="24" height="16" rx="4" fill="#1e293b" />

      {/* Spiky Silver-Gray Hair (Back layer) */}
      <path
        d="M26 52 L16 36 L30 38 L24 18 L42 26 L48 8 L60 22 L74 8 L78 26 L98 16 L90 36 L105 38 L92 54 Z"
        fill="#cbd5e1"
        stroke="#64748b"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Face */}
      <path
        d="M35 46 C35 34, 85 34, 85 46 L83 68 C83 78, 72 84, 60 84 C48 84, 37 78, 37 68 Z"
        fill="#fde6d2"
      />

      {/* Face Mask (Dark Navy covering nose & mouth) */}
      <path
        d="M37 56 Q60 52 83 56 L82 70 C80 79, 71 84, 60 84 C49 84, 40 79, 38 70 Z"
        fill="#1e293b"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
      <path d="M40 62 Q60 58 80 62" stroke="#334155" strokeWidth="1" opacity="0.7" />

      {/* Right Eye (Visible, relaxed sharp look) */}
      <path
        d="M42 48 Q48 45 54 48 Q48 52 42 48 Z"
        fill="#ffffff"
        stroke="#1e293b"
        strokeWidth="1.2"
      />
      <circle cx="48" cy="48" r="2.2" fill="#0f172a" />
      <circle cx="47.3" cy="47.3" r="0.7" fill="#ffffff" />
      {/* Eyebrow */}
      <path d="M41 43 Q48 41 55 44" stroke="#64748b" strokeWidth="1.8" strokeLinecap="round" />

      {/* Tilted Konoha Headband covering left eye */}
      <g transform="rotate(-10 60 40)">
        <rect
          x="32"
          y="33"
          width="56"
          height="13"
          rx="2"
          fill="#1e293b"
          stroke="#0f172a"
          strokeWidth="1.2"
        />
        {/* Metal plate */}
        <rect
          x="45"
          y="34.5"
          width="30"
          height="10"
          rx="2"
          fill="#94a3b8"
          stroke="#475569"
          strokeWidth="1"
        />
        {/* Leaf symbol */}
        <path
          d="M57 39.5 C57 37, 62 36.5, 63 39.5 C63 41.5, 59 42.5, 57 41 M60 39.5 L64 37.5"
          stroke="#1e293b"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </g>

      {/* Top Hair Locks overhanging headband */}
      <path
        d="M34 36 L44 20 L52 33 L62 16 L70 33 L82 22 L86 38 L74 36 L60 31 L46 37 Z"
        fill="#e2e8f0"
        stroke="#64748b"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Mode Badge (Auto-Demo Sharingan / Coach Lightning) */}
      <circle
        cx="95"
        cy="95"
        r="12"
        fill={mode === 'auto' ? '#dc2626' : '#f59e0b'}
        stroke="#0f172a"
        strokeWidth="2"
      />
      {mode === 'auto' ? (
        <g>
          <circle cx="95" cy="95" r="4" fill="#0f172a" />
          <circle cx="95" cy="89" r="1.5" fill="#0f172a" />
          <circle cx="90" cy="98" r="1.5" fill="#0f172a" />
          <circle cx="100" cy="98" r="1.5" fill="#0f172a" />
        </g>
      ) : (
        <path
          d="M96 88 L91 96 L95 96 L94 102 L99 94 L95 94 Z"
          fill="#0f172a"
        />
      )}
    </svg>
  );
};
