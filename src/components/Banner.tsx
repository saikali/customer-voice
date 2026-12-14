import Link from "next/link";
import { SITE } from "@/lib/site";

/** The thin strip on every page that says what this is. */
export function Banner() {
  return (
    <div className="banner" role="note">
      {SITE.banner}
      <span className="sep" aria-hidden="true">
        ·
      </span>
      <Link href="/system/">How it worked</Link>
      {SITE.caseUrl && (
        <>
          <span className="sep" aria-hidden="true">
            ·
          </span>
          <a href={SITE.caseUrl}>Read the case</a>
        </>
      )}
      {SITE.repoUrl && (
        <>
          <span className="sep" aria-hidden="true">
            ·
          </span>
          <a href={SITE.repoUrl}>See the code</a>
        </>
      )}
    </div>
  );
}
