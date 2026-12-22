import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Explicit cleanup guarantees every test starts with an empty DOM,
// even when Vitest runs with globals: false.
afterEach(() => {
  cleanup();
});
