import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage<string>();

// Independe de HTTP: um consumidor de mensagens pode usar o mesmo contexto.
export const CorrelationContext = {
  run<T>(correlationId: string, fn: () => T): T {
    return storage.run(correlationId, fn);
  },

  get(): string | undefined {
    return storage.getStore();
  },
};
