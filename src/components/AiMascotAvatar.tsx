import robotBodyImg from '../assets/ai-robot-body.png';
import robotArmImg from '../assets/ai-robot-arm.png';

export type AiMascotSize = 'sm' | 'md' | 'lg' | 'floating' | 'xl';

// Maintains exact 412:817 padded aspect ratio so the arm pivot (27.67%, 57.28%) aligns pixel-perfectly.
const SIZE_CLASSES: Record<AiMascotSize, string> = {
  sm: 'h-6 w-auto',
  md: 'h-9 w-auto',
  lg: 'h-14 w-auto',
  floating: 'h-16 w-auto sm:h-24',
  xl: 'h-32 w-auto',
};

/**
 * Articulated transparent AI robot cutout: calm gently breathing body layered underneath
 * an independently waving raised peace-sign forearm pivoting at its elbow joint.
 */
export function AiMascotAvatar({
  size = 'md',
  speechText,
  speechAlign = 'center',
  className = '',
}: {
  size?: AiMascotSize;
  speechText?: string;
  speechAlign?: 'center' | 'right';
  className?: string;
}) {
  const alignRight = speechAlign === 'right';

  return (
    <span
      className={`relative inline-flex shrink-0 flex-col bg-transparent ${
        alignRight ? 'items-end' : 'items-center'
      } ${className}`}
    >
      {speechText && (
        <span
          className={`ai-speech-bob relative z-10 mb-1 max-w-[calc(100vw-2rem)] rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-800 shadow-md dark:border-pink-400/40 dark:bg-slate-900 dark:text-pink-100 ${
            alignRight ? 'text-right whitespace-nowrap' : 'whitespace-nowrap'
          }`}
        >
          {speechText}
          <span
            aria-hidden="true"
            className={`absolute -bottom-1 h-2 w-2 rotate-45 border-r border-b border-pink-200 bg-white dark:border-pink-400/40 dark:bg-slate-900 ${
              alignRight ? 'right-4 sm:right-5' : 'left-1/2 -translate-x-1/2'
            }`}
          />
        </span>
      )}

      <span className="ai-robot-idle relative inline-block aspect-[412/817] drop-shadow-[0_6px_10px_rgba(15,23,42,0.2)]">
        <img
          src={robotBodyImg}
          alt="Splitsmart AI Robot"
          draggable={false}
          className={`block select-none object-contain ${SIZE_CLASSES[size]}`}
        />
        <img
          src={robotArmImg}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="ai-robot-arm-wave pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
        />
      </span>
    </span>
  );
}
