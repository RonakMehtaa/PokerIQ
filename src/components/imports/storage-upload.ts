export type UploadHandle = { url: string; token: string; path: string };
const chunkSize = 6 * 1024 * 1024;

export async function uploadOriginal(
  handle: UploadHandle,
  file: File,
  signal: AbortSignal,
  progress: (bytes: number) => void,
) {
  if (file.size <= chunkSize) {
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      const abort = () => request.abort();
      request.open("PUT", handle.url);
      request.setRequestHeader("Content-Type", "text/plain");
      request.upload.onprogress = (event) => progress(event.loaded);
      request.onload = () =>
        request.status >= 200 && request.status < 300
          ? resolve()
          : reject(
              new Error(
                "Storage could not accept this upload. Verify or retry the original file.",
              ),
            );
      request.onerror = () =>
        reject(new Error("Upload interrupted. Resume to retry."));
      request.onabort = () =>
        reject(new DOMException("Upload paused.", "AbortError"));
      request.onloadend = () => signal.removeEventListener("abort", abort);
      if (signal.aborted) reject(signal.reason);
      else {
        signal.addEventListener("abort", abort, { once: true });
        request.send(file);
      }
    });
    return;
  }
  const { Upload } = await import("tus-js-client");
  const endpoint = new URL("/storage/v1/upload/resumable/sign", handle.url)
    .href;
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      void upload.abort().finally(() => reject(signal.reason));
    };
    const finalize = () => signal.removeEventListener("abort", abort);
    const upload = new Upload(file, {
      endpoint,
      headers: { "x-signature": handle.token },
      chunkSize,
      retryDelays: [0, 1000, 3000],
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => endpoint + "/" + handle.path + "/" + file.size,
      metadata: {
        bucketName: "hand-history-originals",
        objectName: handle.path,
        contentType: "text/plain",
        cacheControl: "0",
      },
      onProgress: progress,
      onError: (error) => {
        finalize();
        reject(error);
      },
      onSuccess: () => {
        finalize();
        resolve();
      },
    });
    signal.addEventListener("abort", abort, { once: true });
    void upload
      .findPreviousUploads()
      .then((previous) => {
        if (signal.aborted) {
          finalize();
          reject(signal.reason);
          return;
        }
        if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      })
      .catch((error) => {
        finalize();
        reject(error);
      });
  });
}
