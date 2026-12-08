/**
 * Placeholder until Phase 3. The screens wait for the data layer (Phase 1) and the design system (Phase 2);
 * building them earlier means designing against imagined data. The API this app will read is already live
 * under /api.
 */
export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: '40rem', margin: '4rem auto', padding: '0 1rem' }}>
      <h1>ISA Platform</h1>
      <p>Phase 1: the data layer. No screens yet, by design.</p>
      <p>
        The API is running under <code>/api</code>. Sign in with <code>POST /api/session</code>, then try{' '}
        <code>/api/overview</code>.
      </p>
    </main>
  );
}
