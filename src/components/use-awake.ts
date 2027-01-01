"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};
/** Only enable controls that depend on client-side event handlers once React can handle the first interaction. */
export const useAwake = () => useSyncExternalStore(never, () => true, () => false);
