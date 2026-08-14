// One single not-found component, reached by both paths in this reproduction.
// The marker below is what `verify.mjs` looks for in the initial HTML.
export default function NotFound() {
  return (
    <main>
      <h1>NOT_FOUND_UI_MARKER</h1>
      <p>This page does not exist.</p>
    </main>
  );
}
