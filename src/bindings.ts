/*
 * The app's commands and events: its own (bindings.gen.ts, written from the Rust side by `npm run bindings`), for
 * this app's code and for the desktop app's modules it reuses (scripts/prepare.mjs points their `../bindings` here).
 *
 * Those modules also name commands of the desktop that the phone does not have: its data plugins, its windows, its
 * files. A name this app does not have is typed loosely and, when called, rejects as the desktop's own stand-in does
 * outside the desktop app; the few the shared modules call while they load answer "none" below.
 * src/__tests__/contract.test.ts checks that the code in the build calls no command beyond these.
 */
import { commands as own, events as ownEvents } from "./bindings.gen";

export * from "./bindings.gen";
export type * from "./bindings.desktop";

type AnyCommand = (...args: any[]) => Promise<any>;
type AnyEvent = {
  listen: (cb: (event: { payload: any }) => void) => Promise<() => void>;
  once: (cb: (event: { payload: any }) => void) => Promise<() => void>;
  emit: (payload?: any) => Promise<void>;
};

type Answer<T> = { status: "ok"; data: T } | { status: "error"; error: string };

/** Desktop commands the shared modules call on the phone, answered as a desktop with no data plugin does. */
export const NONE_ON_THE_PHONE = {
  pluginsStatus: async (): Promise<{ port: number; listening: boolean; error: string | null; plugins: any[] }> => ({ port: 0, listening: false, error: null, plugins: [] }),
  pluginEvents: async (_symbol: string): Promise<Answer<any[]>> => ({ status: "ok", data: [] }),
};

const notHere = (name: string): AnyCommand => () => Promise.reject(new Error(`${name} is not available on the phone`));
const silent: AnyEvent = { listen: async () => () => {}, once: async () => () => {}, emit: async () => {} };

export const commands = new Proxy(own as typeof own & typeof NONE_ON_THE_PHONE & Record<string, AnyCommand>, {
  get: (target, name: string) => (target as Record<string, AnyCommand>)[name] ?? (NONE_ON_THE_PHONE as Record<string, AnyCommand>)[name] ?? notHere(name),
});

export const events = new Proxy(ownEvents as typeof ownEvents & Record<string, AnyEvent>, {
  get: (target, name: string) => (target as unknown as Record<string, AnyEvent>)[name] ?? silent,
});
