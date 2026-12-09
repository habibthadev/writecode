import "@testing-library/jest-dom";
import "fake-indexeddb/auto";

// jsdom lacks URL.createObjectURL — stub deterministic blob URLs.
let blobCounter = 0;
URL.createObjectURL = () => `blob:mock-${++blobCounter}`;
URL.revokeObjectURL = () => {};
