import type { ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
}

/** At least 44px tall. Primary uses the accent fill with dark text: white on this orange is only 2.4:1. */
export function Button({ variant = 'secondary', type = 'button', className, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={['isa-button', `isa-button--${variant}`, className].filter(Boolean).join(' ')}
      {...rest}
    />
  );
}
