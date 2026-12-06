import { useCallback, useRef } from 'react';
import type { MutateOptions, UseMutationResult } from '@tanstack/react-query';

/**
 * A mutation that ignores a second call while the first is still on its way. `isPending`
 * only turns true after a re-render, so a quick double click (or Enter pressed twice) could
 * otherwise send the same trip, medicine or approval twice.
 */
export function useOneAtATime<TData, TError, TVariables, TContext>(
  m: UseMutationResult<TData, TError, TVariables, TContext>,
): UseMutationResult<TData, TError, TVariables, TContext> {
  const inFlight = useRef(false);
  const { mutate: run } = m;
  const mutate = useCallback((vars: TVariables, opts?: MutateOptions<TData, TError, TVariables, TContext>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    run(vars, {
      ...opts,
      onSettled: (...args) => {
        inFlight.current = false;
        opts?.onSettled?.(...args);
      },
    });
  }, [run]);
  return { ...m, mutate } as UseMutationResult<TData, TError, TVariables, TContext>;
}
