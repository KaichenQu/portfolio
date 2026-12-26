import fs from "fs";
import path from "path";
import HomePage from "@/components/home-page";

/** Read at build time: a new PDF in public/resume needs a deploy and no code change. */
export default function Page() {
  const pdf = fs
    .readdirSync(path.join(process.cwd(), "public", "resume"))
    .find((f) => f.endsWith(".pdf"));

  return (
    <HomePage resumeUrl={pdf ? `/resume/${encodeURIComponent(pdf)}` : null} />
  );
}
