'use client';

import { useId, useRef, useState } from 'react';

import { useMessages } from '@/lib/i18n/client';

/**
 * A password field you can hear.
 *
 * Screen readers deliberately do not speak the characters of a password field,
 * which is right for shoulder-surfing and wrong for everything else: a typo is
 * undetectable, and all you get back is "that did not match" with no way to
 * find out why. Sighted users solve this by looking at the field. This is the
 * equivalent -- showing the password turns it into ordinary text, which the
 * screen reader will then read back on request.
 *
 * Three smaller things that matter as much for someone typing without sight:
 *
 *   - `autocomplete` is set precisely, so a password manager can fill the field
 *     and the password need never be typed at all. That is the real fix; this
 *     toggle is for when there is no manager.
 *   - Autocapitalise, autocorrect and spellcheck are all off. A phone that
 *     helpfully capitalises the first letter of a passphrase produces a
 *     password the user cannot reproduce and cannot see.
 *   - The field is never cleared on a failed attempt. Wiping it means retyping
 *     the whole thing blind, which is how one typo becomes three.
 */
export function PasswordField({
  name = 'password',
  label,
  autoComplete,
  describedBy,
  disabled,
  hint,
}: {
  name?: string;
  label?: string;
  autoComplete: 'current-password' | 'new-password';
  describedBy?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const m = useMessages();
  const [visible, setVisible] = useState(false);
  const inputId = useId();
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-lg font-semibold">
        {label ?? m.auth.password}
      </label>

      {hint && (
        <p id={hintId} className="text-[var(--ink-soft)]">
          {hint}
        </p>
      )}

      <input
        ref={input}
        id={inputId}
        name={name}
        type={visible ? 'text' : 'password'}
        required
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={[hint ? hintId : null, describedBy].filter(Boolean).join(' ') || undefined}
        disabled={disabled}
        className="max-w-md rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
      />

      <div>
        <button
          type="button"
          // Focus returns to the field so the next thing the screen reader
          // reads is the password itself, which is the point of pressing this.
          onClick={() => {
            setVisible((shown) => !shown);
            input.current?.focus();
          }}
          aria-pressed={visible}
          className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-2 font-semibold"
        >
          {visible ? m.auth.hidePassword : m.auth.showPassword}
          <span className="visually-hidden">
            {visible ? m.auth.hidePasswordHint : m.auth.showPasswordHint}
          </span>
        </button>
      </div>
    </div>
  );
}
