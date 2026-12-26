import {
  DATA_LICENCE_NAME,
  DATA_LICENCE_PREFIX,
  DATA_LICENCE_URL,
} from "@/lib/site-links";

/** The attribution sentence the Province's open licence requires, with its link. */
export function DataLicence() {
  return (
    <>
      {DATA_LICENCE_PREFIX}{" "}
      <a
        href={DATA_LICENCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-white transition-colors"
      >
        {DATA_LICENCE_NAME}
      </a>
      .
    </>
  );
}
