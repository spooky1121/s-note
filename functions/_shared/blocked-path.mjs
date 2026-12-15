// S1-04: development material is not part of the website. These paths exist in
// the repository (docs, tests, migrations, research, scripts, tools) but must
// not be readable on s-note.kr. Each blocked route file re-exports this handler.
// The handler name is not onRequest so this module never becomes a route itself.
export const BLOCKED_PREFIXES = Object.freeze(['docs', 'tests', 'supabase', 'research', 'scripts', 'tools', 'previews', 'services', '.github']);
export const BLOCKED_FILES = Object.freeze(['PROJECT_HISTORY.md', 'README.md', '.gitignore', '.gitattributes']);

export function blockedPathResponse() {
  return new Response('Not found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
