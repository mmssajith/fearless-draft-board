import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "./globals.css";
import { corpusExists } from "../server/corpus.ts";

export const metadata: Metadata = {
  title: { default: "Fearless Draft Board", template: "%s · Fearless Draft Board" },
  description: "Prepare League of Legends drafts across a whole Fearless series.",
};

// Every page reads local databases that change while the app runs.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        {corpusExists() ? children : <MissingData />}
        <footer className="px-4 py-2 text-center text-[11px] leading-snug text-muted">
          Fearless Draft Board isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot
          Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all
          associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </footer>
      </body>
    </html>
  );
}

function MissingData() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-24">
      <h1 className="text-2xl font-semibold">The match data has not been loaded yet</h1>
      <p className="mt-3 text-muted">
        Clone the hackathon data repository next to this project, run{" "}
        <code className="rounded bg-raised px-1.5 py-0.5 text-ink">npm run ingest</code> (about one minute), then reload
        this page. The README has the full steps.
      </p>
    </main>
  );
}
