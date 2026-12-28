import type { IncomingMessage, ServerResponse } from "http";
import app from "../src/app.js";
import { AppDataSource } from "../src/config/data-source.js";

let ready: Promise<unknown> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!AppDataSource.isInitialized) {
    ready ??= AppDataSource.initialize();
    await ready;
  }
  app(req as never, res as never);
}
