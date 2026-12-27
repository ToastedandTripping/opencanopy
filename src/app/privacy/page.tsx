import type { Metadata } from "next";
import Link from "next/link";
import { DataLicence } from "@/components/ui/DataLicence";

export const metadata: Metadata = {
  title: "Privacy | OpenCanopy",
  description: "Privacy policy and data collection practices for OpenCanopy.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0c] text-white">
      <div className="max-w-2xl mx-auto px-6 py-20">
        <Link
          href="/"
          className="text-sm text-zinc-400 hover:text-zinc-300 transition-colors mb-12 block"
        >
          &larr; OpenCanopy
        </Link>

        <h1 className="text-2xl font-semibold text-white mb-2">Privacy</h1>
        <p className="text-sm text-zinc-400 mb-12">Last updated December 2026</p>

        <div className="space-y-10 text-sm text-zinc-400 leading-relaxed">
          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              What the site records
            </h2>
            <p>
              OpenCanopy counts visits with a small script served from this
              site. When a page loads, the script sends the page address, the
              page title, the address of the page that linked here, and the
              size of your screen and browser window.
            </p>
            <p className="mt-3">
              While a page is open the script also records how far you
              scrolled, how long you stayed, when you leave the tab and come
              back, and which menu links and outside links you select.
            </p>
            <p className="mt-3">
              These records go to a function on ssc-ops.netlify.app, a server
              we also operate.
            </p>
            <p className="mt-3">
              It also records the name of your browser and operating system,
              and whether you are on a phone, a tablet or a computer.
              Automated visitors are marked as such. Screen and window sizes
              are rounded to the nearest 100 pixels.
            </p>
            <p className="mt-3">
              Your IP address is used for a moment to limit abuse and is not
              stored.
            </p>
            <p className="mt-3">
              If a link you arrive on carries a map position, the server
              removes it before the visit is saved.
            </p>
            <p className="mt-3">
              Each visit gets a random ID, kept in your browser&apos;s session
              storage and cleared when you close the tab. No cookies are set.
              Nothing is sent to Google, Meta or any advertising network.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              Other services your browser contacts
            </h2>
            <p>
              The base map, the terrain and the satellite images are loaded
              from MapTiler. What you type in the search box is sent to
              MapTiler to find the place.
            </p>
            <p className="mt-3">
              The forest layers are loaded from our file storage at
              Cloudflare. Like any web server, these services see your IP
              address and the part of the map you ask for.
            </p>
            <p className="mt-3">
              If you use the watershed tool or the area calculator, the spot
              or box you pick goes through our site to the Province&apos;s map
              server to look up the answer.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              What stays on your device
            </h2>
            <p>
              The layers you turn on are saved in your browser so the map
              opens the same way next time.
            </p>
            <p className="mt-3">
              The locate button asks your browser for your position and
              centres the map on it. The position can then appear in the
              address bar, so it travels with any link you copy from there.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              Reporting a problem
            </h2>
            <p>
              The report button opens a message in your own email app. It is
              filled in with the map position, the layers shown, your
              browser&apos;s description and the page address, so the report
              points at what you saw. You can delete any line first.
            </p>
            <p className="mt-3">
              When you press an email or report link, the counter records that
              you pressed it, but not what you write.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              What we do not collect
            </h2>
            <p>
              OpenCanopy has no accounts and asks for no name or email
              address. No identifier follows you from one visit to the next,
              and nothing is sold to or shared with advertisers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              Data sources
            </h2>
            <p>
              The forest, logging, fire and park data comes from public BC
              Government datasets, including the BC Data Catalogue and the
              Vegetation Resources Inventory. The base map and satellite
              images come from MapTiler. OpenCanopy is independent, and is not
              affiliated with or endorsed by the Province of British Columbia.
            </p>
            <p className="mt-3">
              <DataLicence />
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              Open source
            </h2>
            <p>
              The full source code, including the visit counter
              (public/tracker.js), is on{" "}
              <a
                href="https://github.com/ToastedandTripping/opencanopy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-300 hover:text-white transition-colors underline underline-offset-2"
              >
                GitHub
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium text-zinc-200 mb-3">
              A correction
            </h2>
            <p>
              From May 18 to December 22, 2026, the visit counter saved IP
              addresses and the position of the map. This page said it
              didn&apos;t, and that was wrong. On December 22 we removed them
              from our records and stopped keeping them. Since December 26 the
              site no longer sends the counter a map position at all.
            </p>
          </section>

          <p>
            For questions about privacy, write to{" "}
            <a
              href="mailto:opencanopymap@gmail.com"
              className="text-zinc-300 hover:text-white transition-colors underline underline-offset-2"
            >
              opencanopymap@gmail.com
            </a>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
