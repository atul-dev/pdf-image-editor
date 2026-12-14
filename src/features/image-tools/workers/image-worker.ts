/// <reference lib="webworker" />
import { compressImage, offscreenBackend } from '../lib/encoder';
import type { ImageWorkerRequest, ImageWorkerResponse } from '../lib/types';

/** Image compression worker: decodes, resizes and encodes one image per message. */
self.onmessage = async (event: MessageEvent<ImageWorkerRequest>) => {
  const { id, file, settings, capabilities } = event.data;
  let response: ImageWorkerResponse;
  try {
    response = { id, ok: true, result: await compressImage(file, settings, capabilities, offscreenBackend) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
};
