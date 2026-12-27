import type { Metadata } from "next";
import { CommentPage } from "@/components/comment/CommentPage";
import styles from "@/components/comment/comment.module.css";
import { Footer } from "@/components/landing/Footer";
import { DESCRIPTION, PAGE_TITLE } from "@/lib/comment-periods/words";

/*
 * Share card: opengraph-image.png and twitter-image.png, each with its .alt.txt,
 * are in this folder, and Next adds the tags. The openGraph object below replaces
 * the site's, picture and all, so without the files there would be none. Do not
 * set `images` here, which would make Next pass over the files.
 */
export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/comment" },
  // Next replaces these objects whole, so the site-wide fields are repeated.
  openGraph: {
    title: PAGE_TITLE,
    description: DESCRIPTION,
    url: "/comment",
    type: "website",
    locale: "en_CA",
    siteName: "OpenCanopy",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: DESCRIPTION,
  },
};

export default function Page() {
  return (
    <div className={styles.page}>
      <CommentPage />
      <Footer openLicence={false} />
    </div>
  );
}
