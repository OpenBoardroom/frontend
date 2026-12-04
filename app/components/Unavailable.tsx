/** What a data page shows, under its own heading, when the database can't be read (served as 503, never cached). */
export function Unavailable({ heading }: { heading: string }) {
  return (
    <main className="page">
      <h1>{heading}</h1>
      <p>
        This information is unavailable right now. Please try again shortly.
      </p>
    </main>
  );
}
