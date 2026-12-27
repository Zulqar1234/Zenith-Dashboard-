import React from 'react';

interface ZenithLogoProps {
  size?: number;
  className?: string;
}

export const ZenithLogo: React.FC<ZenithLogoProps> = ({ size = 32, className = '' }) => (
  <img
    src="/assets/aistudio/zenith_logo_512.png"
    alt="Zenith logo"
    width={size}
    height={size}
    style={{ width: size, height: size }}
    className={`object-contain select-none ${className}`}
    draggable={false}
  />
);

export const DiscordIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);

export const ServerEmblem: React.FC<{
  iconKey: string;
  iconUrl?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}> = ({ iconKey, iconUrl, name, size = 'md' }) => {
  const [imgFailed, setImgFailed] = React.useState(false);
  const dim =
    size === 'sm'
      ? 'w-10 h-10 rounded-xl'
      : size === 'xl'
        ? 'w-20 h-20 sm:w-[105px] sm:h-[105px] rounded-2xl'
        : size === 'lg'
        ? 'w-[76px] h-[76px] rounded-2xl'
        : 'w-16 h-16 rounded-2xl';

  if (iconUrl && !imgFailed) {
    return (
      <img
        src={iconUrl}
        alt={`${name} icon`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dim} object-cover border border-white/10 bg-[#08080a] shrink-0`}
      />
    );
  }

  if (iconKey === 'zenith') {
    return (
      <div className={`${dim} bg-[#09090d] border border-white/10 flex items-center justify-center shrink-0`}>
        <ZenithLogo
          size={size === 'xl' ? 68 : size === 'lg' ? 52 : size === 'sm' ? 28 : 44}
        />
      </div>
    );
  }

  if (iconKey === 'yessmartypie') {
    return (
      <div className={`${dim} bg-[#f4f4f6] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden`}>
        <svg viewBox="0 0 64 64" className="w-full h-full">
          <circle cx="32" cy="36" r="18" fill="#18181b" />
          <path d="M14 28c2-14 34-16 36 0l-6-4-8 6-6-6-8 6-8-2z" fill="#111114" />
          <rect x="20" y="30" width="24" height="18" rx="8" fill="#f3d2b8" />
          <rect x="22" y="34" width="8" height="6" rx="1.5" fill="none" stroke="#18181b" strokeWidth="2.4" />
          <rect x="34" y="34" width="8" height="6" rx="1.5" fill="none" stroke="#18181b" strokeWidth="2.4" />
          <line x1="30" y1="37" x2="34" y2="37" stroke="#18181b" strokeWidth="2.2" />
          <circle cx="26" cy="37" r="1.4" fill="#18181b" />
          <circle cx="38" cy="37" r="1.4" fill="#18181b" />
        </svg>
      </div>
    );
  }

  if (iconKey === 'battlepie') {
    return (
      <div className={`${dim} bg-gradient-to-br from-[#3b0f5e] via-[#1c2357] to-[#0f3d2e] border border-white/10 flex flex-col items-center justify-center shrink-0`}>
        <span className="text-[11px] font-extrabold tracking-tight text-amber-300 leading-none">BATTLE</span>
        <span className="text-[13px] font-black tracking-tight text-emerald-300 leading-none mt-0.5">PIE</span>
      </div>
    );
  }

  if (iconKey === 'shadow') {
    return (
      <div className={`${dim} bg-gradient-to-br from-[#1f1635] via-[#121218] to-[#2e1024] border border-purple-400/25 flex items-center justify-center shrink-0`}>
        <span className="text-[11px] font-extrabold tracking-wider text-purple-200 uppercase text-center leading-tight px-1">
          DARK
          <br />
          REIGN
        </span>
      </div>
    );
  }

  if (iconKey === 'sidhu') {
    return (
      <div className={`${dim} bg-gradient-to-br from-[#2d2310] via-[#17130c] to-[#3f2e12] border border-amber-400/35 flex items-center justify-center shrink-0`}>
        <span className="text-lg font-extrabold text-amber-300">SL</span>
      </div>
    );
  }

  const initials = name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'Z';

  return (
    <div className={`${dim} bg-[#181820] border border-white/10 flex items-center justify-center font-bold text-white shrink-0`}>
      {initials}
    </div>
  );
};
