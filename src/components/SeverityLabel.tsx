import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { DiagnosticSeverity } from '../core/types';

interface SeverityLabelProps {
  severity: DiagnosticSeverity;
  text: string;
}

export function SeverityLabel({ severity, text }: SeverityLabelProps) {
  if (severity === 'ok') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{text}</span>
      </span>
    );
  }
  if (severity === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{text}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F87171]">
      <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
