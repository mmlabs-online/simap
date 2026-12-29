// The imports of the demo's browser entry that Vite turns into strings (scripts/tug-demo.mjs).
declare module "*?inline" {
  const data: string;
  export default data;
}
declare module "*?raw" {
  const text: string;
  export default text;
}
