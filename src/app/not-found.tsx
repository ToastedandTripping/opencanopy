import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Not found | OpenCanopy",
};

const LINK =
  "text-zinc-300 hover:text-white underline underline-offset-2 transition-colors";

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0a0a0c] px-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold text-white">
          There&apos;s nothing at this address.
        </h1>
        <p className="mt-3 text-sm text-zinc-400">
          The link may be out of date or mistyped.
        </p>
        <p className="mt-6 flex justify-center gap-6 text-sm">
          <Link href="/" className={LINK}>
            Back to the story
          </Link>
          <Link href="/map" className={LINK}>
            Open the map
          </Link>
        </p>
      </div>
    </main>
  );
}
