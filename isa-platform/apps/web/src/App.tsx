import { Card, Section, Shell } from '@isa/ui';

const NAV = [{ label: 'Overview', href: '/', current: true }];

/**
 * Placeholder until Phase 3. The data layer (Phase 1) and the design system (Phase 2) exist; the screens are
 * built next, composed from @isa/ui. The API this app will read is already live under /api.
 */
export function App() {
  return (
    <Shell brand="ISA" nav={NAV}>
      <h1 className="display mb-6">ISA Platform</h1>
      <Section label="Status">
        <Card>
          <p className="card-title">Screens arrive in Phase 3</p>
          <p className="body measure text-ink-secondary">
            The data layer and the design system are built. Sign in with <code>POST /api/session</code>, then try{' '}
            <code>/api/overview</code>. The component library is in Storybook: <code>npm run storybook</code>.
          </p>
        </Card>
      </Section>
    </Shell>
  );
}
