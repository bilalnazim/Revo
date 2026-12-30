'use client';

import Link from 'next/link';

import { CameraCapture } from '@/components/CameraCapture';
import { useIsHandheld } from '@/lib/client/useIsHandheld';
import { useMessages } from '@/lib/i18n/client';

/**
 * The page-capture screen is a phone feature: it uses the device camera to
 * photograph a page. On a pointer-precise desktop it is not offered — the entry
 * link is hidden by CSS, and anyone who reaches /capture directly (a bookmark, a
 * shared link) is told to use a phone rather than being shown a camera that would
 * grab a desktop webcam. The camera itself is only mounted once the device is
 * confirmed handheld, so `getUserMedia` never runs on a desktop.
 */
export function CaptureView() {
  const m = useMessages();
  const handheld = useIsHandheld();

  if (handheld === false) {
    return (
      <>
        <h1 className="text-3xl font-bold">{m.titles.capture}</h1>
        <p className="mt-3 text-[var(--ink-soft)]">{m.capture.desktopOnly}</p>
        <p className="mt-10">
          <Link href="/upload" className="font-semibold text-[var(--accent)] underline">
            {m.capture.addFileInstead}
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.capture}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{m.capture.intro}</p>

      <h2 className="mt-8 text-xl font-bold">{m.capture.howItSounds}</h2>
      <ul className="mt-3 flex list-disc flex-col gap-2 pl-6">
        {m.capture.bullets.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      {handheld === true && <CameraCapture />}

      <p className="mt-10">
        <Link href="/upload" className="font-semibold text-[var(--accent)] underline">
          {m.capture.addFileInstead}
        </Link>
      </p>
    </>
  );
}
