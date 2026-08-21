import { useState } from 'react';

export type SortField = 'profit' | 'roi' | 'winRate' | 'totalBets' | 'totalStaked' | 'maxProfit' | 'maxLoss' | 'avgOdds' | 'eventCount';
export type SortDir = 'asc' | 'desc';

interface SortToggleProps {
  field: SortField;
  currentField: SortField;
  currentDir: SortDir;
  label: string;
  onSort: (field: SortField) => void;
}

export function SortToggle({ field, currentField, currentDir, label, onSort }: SortToggleProps) {
  const active = currentField === field;
  const arrow = active ? (currentDir === 'asc' ? ' ↑' : ' ↓') : '';
  return (
    <button
      className={`sort-toggle${active ? ' active' : ''}`}
      onClick={() => onSort(field)}
      title={`Ordenar por ${label}`}
    >
      {label}{arrow}
    </button>
  );
}

export function useSort(initial: SortField = 'profit', initialDir: SortDir = 'desc') {
  const [field, setField] = useState(initial);
  const [dir, setDir] = useState<SortDir>(initialDir);

  const onSort = (f: SortField) => {
    if (f === field) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setField(f); setDir('desc'); }
  };

  return { field, dir, onSort };
}
