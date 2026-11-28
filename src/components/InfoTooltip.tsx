import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { ARCHITECT_GLOSSARY } from '../data/glossary';

interface InfoTooltipProps {
  termKey: keyof typeof ARCHITECT_GLOSSARY;
  triggerLabel?: string;
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  termKey,
  triggerLabel,
}) => {
  const entry = ARCHITECT_GLOSSARY[termKey];
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = 288;
    const margin = 12;
    const left = Math.max(
      margin,
      Math.min(window.innerWidth - popW - margin, rect.left - popW + rect.width + 24)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow > 210
        ? rect.bottom + 8
        : Math.max(margin, rect.top - 195);
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen]);

  if (!entry) return null;

  return (
    <span className="inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-label={entry.title}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={
          triggerLabel
            ? 'inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 rounded'
            : 'inline-flex items-center justify-center w-4 h-4 text-slate-400 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 rounded transition-colors'
        }
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
        {triggerLabel && <span>{triggerLabel}</span>}
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={entry.title}
          style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: '288px' }}
          className="fixed z-50 bg-white border border-slate-200 rounded-lg shadow-lg p-3.5 text-left space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-900 leading-snug">
              {entry.title}
            </h4>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
              aria-label="Fermer l’aide"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-700 leading-relaxed">{entry.summary}</p>
          <p className="text-[11px] text-slate-600 leading-relaxed border-t border-slate-100 pt-2">
            {entry.impact}
          </p>
          <div className="text-[11px] font-mono text-blue-700 bg-blue-50/70 border border-blue-100 rounded px-2 py-1.5 leading-snug">
            {entry.example}
          </div>
        </div>
      )}
    </span>
  );
};
