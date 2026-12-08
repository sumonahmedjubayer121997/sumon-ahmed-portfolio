import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface CrosshairValue {
  /** The hovered or focused time (UTC ms), shared by every chart on the same time axis. */
  time: number | null;
  setTime: (t: number | null) => void;
}

const Ctx = createContext<CrosshairValue | null>(null);

/**
 * One crosshair for every chart inside it (guide chapter 21): hovering the price chart moves the crosshair on
 * the drawdown chart beneath it, which is what makes several charts read as one instrument.
 */
export function CrosshairProvider({ children }: { children: ReactNode }) {
  const [time, setTime] = useState<number | null>(null);
  const value = useMemo(() => ({ time, setTime }), [time]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The shared crosshair, or a private one when the chart is used alone. */
export function useCrosshair(): CrosshairValue {
  const shared = useContext(Ctx);
  const [time, setTime] = useState<number | null>(null);
  return shared ?? { time, setTime };
}
