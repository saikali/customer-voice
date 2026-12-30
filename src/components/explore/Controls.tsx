"use client";

import { useId } from "react";
import { isoDay, PERIODS, type PeriodId, type Range } from "@/lib/explore";

const DAY = 24 * 60 * 60 * 1000;

/** A row of buttons where one is selected. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Last 7d, 14d, 30d, 90d, all time, or two dates. */
export function PeriodPicker({
  value,
  onChange,
  custom,
  onCustom,
  bounds,
  showLabel = true,
}: {
  value: PeriodId;
  onChange: (id: PeriodId) => void;
  custom: Range;
  onCustom: (r: Range) => void;
  bounds: Range;
  showLabel?: boolean;
}) {
  const id = useId();
  const options = [
    ...PERIODS.map((p) => ({ id: p.id as PeriodId, label: p.label })),
    { id: "custom" as const, label: "Custom" },
  ];
  const toDay = (v: string) => Date.parse(`${v}T00:00:00Z`);
  return (
    <div className="row">
      {showLabel && <span className="filter-label">Period</span>}
      <Segmented label="Period" options={options} value={value} onChange={onChange} />
      {value === "custom" && (
        <span className="row small dates">
          <span className="date">
            <label htmlFor={`${id}-from`}>From</label>
            <input
              id={`${id}-from`}
              type="date"
              className="input"
              min={isoDay(bounds.from)}
              max={isoDay(custom.to - DAY)}
              value={isoDay(custom.from)}
              onChange={(e) => e.target.value && onCustom({ ...custom, from: toDay(e.target.value) })}
            />
          </span>
          <span className="date">
            <label htmlFor={`${id}-to`}>To</label>
            <input
              id={`${id}-to`}
              type="date"
              className="input"
              min={isoDay(custom.from)}
              max={isoDay(bounds.to - DAY)}
              value={isoDay(custom.to - DAY)}
              onChange={(e) => e.target.value && onCustom({ ...custom, to: toDay(e.target.value) + DAY })}
            />
          </span>
        </span>
      )}
    </div>
  );
}

/** An (i) marker whose explanation shows on hover and focus, and is read by screen readers. */
export function Info({ text }: { text: string }) {
  return (
    <span className="info" tabIndex={0} aria-label={text} data-tip={text}>
      <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
        <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.1" />
        <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="8" cy="4.9" r="0.85" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Toggle buttons where several can be on. None on means "all". */
export function MultiToggle<T extends string>({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: readonly { id: T; label: string }[];
  value: readonly T[];
  onChange: (ids: T[]) => void;
}) {
  const toggle = (id: T) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="segmented" role="group" aria-label={label}>
      <button type="button" aria-pressed={value.length === 0} onClick={() => onChange([])}>
        {allLabel}
      </button>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value.includes(o.id)} onClick={() => toggle(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
