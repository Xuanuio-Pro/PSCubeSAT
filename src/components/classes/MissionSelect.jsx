import { useEffect, useId, useRef, useState } from 'react';
import { CheckIcon } from '../common/HeaderIcons';

/**
 * Custom dropdown menu matching the CubeSAT Mission Control design language:
 * frosted glass floating panel, smooth reveal animation, optional status dot or subtitle.
 */
export default function MissionSelect({
  value = '',
  onChange,
  options = [],
  placeholder = 'Chọn...',
  disabled = false,
  required = false,
  id = undefined,
  ariaLabel = undefined,
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef(null);
  const listId = useId();

  const selected = options.find((opt) => String(opt.value) === String(value));

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle() {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((opt) => String(opt.value) === String(value));
        setActiveIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  }

  function pick(opt) {
    onChange(opt.value);
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (disabled) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        toggle();
        return;
      }
      setActiveIndex((idx) => (options.length ? (idx + 1) % options.length : -1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        toggle();
        return;
      }
      setActiveIndex((idx) => (options.length ? (idx - 1 + options.length) % options.length : -1));
    } else if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault();
      if (options[activeIndex]) pick(options[activeIndex]);
    }
  }

  return (
    <div className={`mc-dropdown${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`} ref={rootRef}>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          className="mc-dropdown-native-guard"
          value={value ?? ''}
          onChange={() => {}}
          required
        />
      )}
      <button
        type="button"
        id={id}
        className="mc-dropdown-trigger"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={toggle}
        onKeyDown={handleKeyDown}
      >
        <span className="mc-dropdown-value">
          {selected ? (
            <span className="mc-dropdown-label">{selected.label}</span>
          ) : (
            <span className="mc-dropdown-placeholder">{placeholder}</span>
          )}
        </span>
        <svg className="mc-dropdown-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>

      {open && (
        <div className="mc-dropdown-menu" role="listbox" id={listId}>
          {options.length === 0 ? (
            <div className="mc-dropdown-empty">Không có lựa chọn phù hợp</div>
          ) : (
            options.map((opt, idx) => {
              const isSelected = String(opt.value) === String(value);
              const isFocused = idx === activeIndex;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`mc-dropdown-option${isSelected ? ' is-selected' : ''}${isFocused ? ' is-focused' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => pick(opt)}
                >
                  <span className="mc-dropdown-option-main">
                    <span className="mc-dropdown-option-copy">
                      <strong>{opt.label}</strong>
                      {opt.sub && <small>{opt.sub}</small>}
                    </span>
                  </span>
                  {isSelected && (
                    <span className="mc-dropdown-check" aria-hidden="true">
                      <CheckIcon size={13} />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
