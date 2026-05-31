// `fake-indexeddb/auto` monkey-patches `globalThis.indexedDB` with an
// in-memory implementation. Scoped import — persistence tests load it
// individually so jsdom tests elsewhere don't pay the cost.
import 'fake-indexeddb/auto';
