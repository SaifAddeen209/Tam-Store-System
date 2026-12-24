/** What an admin action tells the person who pressed the button. */
export type Undo = { kind: "review" | "move" | "rates"; id: string };
export type Result = { ok: string; undo?: Undo; link?: { href: string; label: string } } | { error: string } | { warn: string };

/** Stops the work and rolls it back. The message is shown to staff as written. */
export class Refusal extends Error {}
/** Like Refusal, but staff may go ahead after reading the message. */
export class Warning extends Error {}
