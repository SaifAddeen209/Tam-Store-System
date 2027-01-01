import { notFound } from "next/navigation";

/** An address the store does not have. The store says so itself, in its own look. */
export default function Missing() {
  notFound();
}
