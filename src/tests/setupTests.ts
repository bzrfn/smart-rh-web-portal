import '@testing-library/jest-dom';
// jsdom does not expose the encoding API that browsers and React Router 7 use.
// @ts-ignore -- Node globals are used only by the Jest environment.
import { TextDecoder, TextEncoder } from 'node:util';

Object.assign(globalThis, { TextEncoder, TextDecoder });
