import { Button, Card, TextField } from '@isa/ui';
import { useState, type FormEvent } from 'react';
import { useSignIn } from '../api/queries';

/** One user, one password (docs/DECISIONS.md D-003). */
export function SignIn() {
  const [password, setPassword] = useState('');
  const signIn = useSignIn();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password) signIn.mutate(password);
  };
  return (
    <main id="main" className="isa-signin">
      <Card as="section" aria-label="Sign in">
        <h1 className="display">ISA</h1>
        <form className="isa-form" onSubmit={submit}>
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={signIn.error?.message}
            required
          />
          <div className="isa-form__actions">
            <Button variant="primary" type="submit" disabled={signIn.isPending}>
              {signIn.isPending ? 'Signing in…' : 'Sign in'}
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}
