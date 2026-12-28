'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyableTextProps {
  value?: string;
  text?: string;
  label?: string;
  displayText?: string;
  className?: string;
  iconClassName?: string;
  title?: string;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    // Ignore
  }
  return false;
}

export default function CopyableText({
  value,
  text,
  label,
  displayText,
  className = '',
  iconClassName = 'w-3 h-3',
  title,
}: CopyableTextProps) {
  const [copied, setCopied] = useState(false);
  const resolvedValue = value ?? text ?? '';

  if (!resolvedValue) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const ok = await copyToClipboard(resolvedValue);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      title={title || `Tap to copy ${label || resolvedValue}`}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors cursor-pointer select-all active:scale-[0.98] ${
        copied
          ? 'bg-emerald-100 text-emerald-900'
          : 'hover:bg-slate-100 text-current'
      } ${className}`}
    >
      <span className="truncate">{displayText ?? resolvedValue}</span>
      {copied ? (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-emerald-800 shrink-0">
          <Check className={iconClassName} />
          <span>Copied</span>
        </span>
      ) : (
        <Copy className={`${iconClassName} opacity-55 shrink-0`} />
      )}
    </button>
  );
}
