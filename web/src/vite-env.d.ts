/// <reference types="vite/client" />

/**
 * Git short SHA of the commit the app was built from. Injected by
 * `vite.config.ts` via `define`. `'uncommitted'` when the working
 * tree is not a git checkout.
 */
declare const __WASMVAULT_GIT_SHA__: string;

declare module '*.md?raw' {
  const content: string;
  export default content;
}
