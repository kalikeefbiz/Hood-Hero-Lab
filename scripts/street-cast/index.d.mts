import type { Document } from "@gltf-transform/core";

export function fitActor(id: string): Promise<{
  doc: Document;
  write(path: string): Promise<void>;
}>;
export function buildPeople(out: string, ids?: string[]): Promise<void>;
