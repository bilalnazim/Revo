'use client';

import { useEffect, useRef, useState } from 'react';

import { submitSurvey } from '@/app/arc-actions';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { attempt } from '@/lib/client/attempt';
import { useLocale } from '@/lib/i18n/client';
import type { Locale } from '@/lib/i18n/locale';
import type { Messages } from '@/lib/i18n/messages';
import { SCALE_POINTS, text, type Question, type Survey } from '@/lib/arc/questions';
import type { Problem } from '@/lib/arc/validate';

/**
 * The survey, as a form a screen reader user can complete without a mouse.
 *
 * Every question is a fieldset with the question as its legend, so moving
 * into any option announces the question first. Required questions say so in
 * the legend rather than with an asterisk, which is not read. Problems come
 * back as a list of links at the top -- focused, so it is heard -- and as a
 * marked, described field at each question, so it is found again.
 *
 * Nothing is submitted until the server accepts every answer; a refused
 * submission keeps everything already filled in.
 */
export function SurveyForm({ survey }: { survey: Survey }) {
  const { locale, m } = useLocale();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { announce } = useAnnouncer();
  const summaryRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (problems.length > 0 || failure) summaryRef.current?.focus();
  }, [problems, failure]);

  // Changing the interface language reloads the page; without this, every
  // answer given so far was silently cleared (test report BUG-05).
  useEffect(() => {
    if (formRef.current) restoreDraft(formRef.current);
  }, []);

  const problemFor = (id: string) => problems.find((p) => p.id === id);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    setPending(true);
    setProblems([]);
    setFailure(null);
    announce(m.survey.sending);

    const result = await attempt(submitSurvey(data), m.common.noAnswer);

    // Success redirects on the server; only a refusal returns.
    setPending(false);
    if (result && !result.ok) {
      if ('problems' in result) {
        setProblems(result.problems);
        announce(m.survey.needAttention(result.problems.length), 'assertive');
      } else {
        setFailure(result.message);
        announce(result.message, 'assertive');
      }
    }
  }

  return (
    <form
      ref={formRef}
      method="post"
      onSubmit={onSubmit}
      onChange={(event) => saveDraft(event.currentTarget)}
      noValidate
      className="mt-8 flex flex-col gap-10"
    >
      {(problems.length > 0 || failure) && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          className="rounded border-2 border-[var(--danger)] p-4"
        >
          <h2 className="font-bold text-[var(--danger)]">
            {failure ? m.survey.notSent : m.survey.someNeedAttention}
          </h2>
          {failure && <p className="mt-1">{failure}</p>}
          {problems.length > 0 && (
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-6">
              {problems.map((p) => (
                <li key={p.id}>
                  <a href={`#q-${p.id}`} className="text-[var(--accent)] underline underline-offset-4">
                    {p.message}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {survey.sections.map((section, i) => (
        <section key={section.title.en} aria-labelledby={`section-${i}`} className="flex flex-col gap-8">
          <div>
            <h2 id={`section-${i}`} className="text-2xl font-bold">
              {text(section.title, locale)}
            </h2>
            {section.intro && <p className="mt-1 text-[var(--ink-soft)]">{text(section.intro, locale)}</p>}
          </div>

          {section.questions.map((q) => (
            <QuestionField key={q.id} question={q} problem={problemFor(q.id)} disabled={pending} locale={locale} m={m} />
          ))}
        </section>
      ))}

      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending ? m.survey.submitting : m.survey.submit}
        </button>
      </div>
    </form>
  );
}

/**
 * Answers in progress, kept for this browser tab only.
 *
 * Session storage rather than anything sent to the server: nothing is recorded
 * until the teacher chooses to send, and the draft goes when the tab closes.
 * Cleared on the thank-you page, so a sent survey never reappears filled in.
 */
const DRAFT_KEY = 'arc-survey-draft';

function saveDraft(form: HTMLFormElement): void {
  const answers: [string, string][] = [];
  for (const element of Array.from(form.elements)) {
    if (element instanceof HTMLInputElement) {
      if ((element.type === 'radio' || element.type === 'checkbox') && element.checked) {
        answers.push([element.name, element.value]);
      }
    } else if (element instanceof HTMLTextAreaElement && element.value) {
      answers.push([element.name, element.value]);
    }
  }
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
  } catch {
    // Storage can be unavailable (private mode); the survey still works.
  }
}

function restoreDraft(form: HTMLFormElement): void {
  let answers: unknown;
  try {
    answers = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '[]');
  } catch {
    return;
  }
  if (!Array.isArray(answers) || answers.length === 0) return;
  const given = answers.filter(
    (a): a is [string, string] => Array.isArray(a) && typeof a[0] === 'string' && typeof a[1] === 'string',
  );

  for (const element of Array.from(form.elements)) {
    if (element instanceof HTMLInputElement && (element.type === 'radio' || element.type === 'checkbox')) {
      element.checked = given.some(([name, value]) => name === element.name && value === element.value);
    } else if (element instanceof HTMLTextAreaElement) {
      const answer = given.find(([name]) => name === element.name);
      if (answer) element.value = answer[1];
    }
  }
}

/** Rendered on the thank-you page: the answers have been sent. */
export function ForgetSurveyDraft() {
  useEffect(() => {
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Nothing to forget.
    }
  }, []);
  return null;
}

function QuestionField({
  question: q,
  problem,
  disabled,
  locale,
  m,
}: {
  question: Question;
  problem?: Problem;
  disabled: boolean;
  locale: Locale;
  m: Messages;
}) {
  const label = text(q.text, locale);
  const help = q.help ? text(q.help, locale) : null;
  const helpId = `help-${q.id}`;
  const problemId = `problem-${q.id}`;
  const describedBy = [help ? helpId : null, problem ? problemId : null].filter(Boolean).join(' ') || undefined;

  const legend = (
    <legend className="text-lg font-semibold">
      {label}
      {q.required && <span className="font-normal text-[var(--ink-soft)]"> {m.survey.required}</span>}
    </legend>
  );

  const notes = (
    <>
      {help && (
        <p id={helpId} className="text-[var(--ink-soft)]">
          {help}
        </p>
      )}
      {problem && (
        <p id={problemId} className="font-semibold text-[var(--danger)]">
          {problem.message}
        </p>
      )}
    </>
  );

  const box = `flex flex-col gap-2 rounded border p-4 ${
    problem ? 'border-2 border-[var(--danger)]' : 'border-[var(--line)]'
  }`;

  if (q.kind === 'text') {
    return (
      <div id={`q-${q.id}`} className={box}>
        <label htmlFor={`field-${q.id}`} className="text-lg font-semibold">
          {label}
          {q.required && <span className="font-normal text-[var(--ink-soft)]"> {m.survey.required}</span>}
        </label>
        {notes}
        <textarea
          id={`field-${q.id}`}
          name={q.id}
          rows={5}
          maxLength={q.maxLength}
          aria-describedby={describedBy}
          aria-invalid={problem ? true : undefined}
          disabled={disabled}
          className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
        />
      </div>
    );
  }

  if (q.kind === 'scale') {
    return (
      <fieldset
        id={`q-${q.id}`}
        aria-describedby={describedBy}
        aria-invalid={problem ? true : undefined}
        disabled={disabled}
        className={box}
      >
        {legend}
        {notes}
        <div className="flex flex-wrap gap-3">
          {SCALE_POINTS.map((point) => (
            <label key={point} className="flex items-center gap-2 rounded border border-[var(--line)] px-3 py-2">
              <input type="radio" name={q.id} value={point} className="h-6 w-6" />
              <span>
                {point}
                {point === 1 && <span className="visually-hidden">, {text(q.low, locale)}</span>}
                {point === 5 && <span className="visually-hidden">, {text(q.high, locale)}</span>}
              </span>
            </label>
          ))}
        </div>
        <p aria-hidden="true" className="text-[var(--ink-soft)]">
          {m.survey.scaleEnds(text(q.low, locale), text(q.high, locale))}
        </p>
      </fieldset>
    );
  }

  const type = q.kind === 'choice' ? 'radio' : 'checkbox';
  return (
    <fieldset
      id={`q-${q.id}`}
      aria-describedby={describedBy}
      aria-invalid={problem ? true : undefined}
      disabled={disabled}
      className={box}
    >
      {legend}
      {notes}
      <div className="flex flex-col gap-2">
        {q.options.map((option) => (
          <label key={option.value} className="flex items-center gap-3">
            <input type={type} name={q.id} value={option.value} className="h-6 w-6" />
            <span>{text(option.label, locale)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
