import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="sheet p-8 text-center">
      <h1>Page not found</h1>
      <p className="mt-2 text-muted">The address may be old or mistyped.</p>
      <Link href="/" className="btn-primary mt-4">
        Go to the home page
      </Link>
    </div>
  );
}
