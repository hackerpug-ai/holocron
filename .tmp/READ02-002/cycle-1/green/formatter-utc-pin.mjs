// AC-2 deterministic probe: the exact `Intl.DateTimeFormat` expression from
// page.tsx's `PUBLIC_READER_DATE_FORMATTER`, run under TZ=America/Los_Angeles
// (8h west of UTC) to prove the `timeZone: 'UTC'` argument is load-bearing.
const FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const WITHOUT_PIN = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const MIDNIGHT = "2026-03-12T00:00:00.000Z"; // AC-2 GIVEN (unit-test input)
const NOON = "2026-03-12T12:00:00.000Z";     // seeded reality (PLAT-005 noon-UTC)

console.log(`process.TZ = ${process.env.TZ ?? "(unset)"}`);
console.log(`FORMATTER.format(MIDNIGHT) = ${FORMATTER.format(new Date(MIDNIGHT))}`);
console.log(`FORMATTER.format(NOON)    = ${FORMATTER.format(new Date(NOON))}`);
console.log(`WITHOUT_PIN.format(MIDNIGHT) = ${WITHOUT_PIN.format(new Date(MIDNIGHT))}  <-- the wrong date a missing pin produces`);
console.log(`machine instant via toISOString(MIDNIGHT) = ${new Date(MIDNIGHT).toISOString()}`);
