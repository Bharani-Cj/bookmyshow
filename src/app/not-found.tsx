import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 py-16">
      <h1 className="display text-[48px] font-extrabold">Nothing playing here</h1>
      <p className="text-ink-2">That page doesn&apos;t exist. It may have been deleted.</p>
      <Link href="/" className="font-semibold underline">
        Back to your alerts
      </Link>
    </main>
  );
}
