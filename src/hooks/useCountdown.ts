import { useEffect, useState } from 'react';

/** Milliseconds until `deadline`, corrected for the server clock offset. */
export function useCountdown(deadline: number | null, clockOffset: number): number {
  const [remaining, setRemaining] = useState<number>(() =>
    deadline === null ? 0 : Math.max(0, deadline - (Date.now() + clockOffset)),
  );

  useEffect(() => {
    if (deadline === null) {
      setRemaining(0);
      return;
    }
    const update = () => setRemaining(Math.max(0, deadline - (Date.now() + clockOffset)));
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [deadline, clockOffset]);

  return remaining;
}
