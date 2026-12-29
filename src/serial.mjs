// The only live I/O boundary. It never asks for a writer, sends commands,
// changes control lines or silently reconnects.
export async function listen(port, options, onData, signal, onOpen = () => {}, onEnd = () => {}) {
  if (signal.aborted) return;
  await port.open(options);
  let reader;
  const stop = () => { if (reader) void reader.cancel().catch(() => {}); };
  try {
    if (signal.aborted) return;
    if (!port.readable) throw new Error("No readable stream on this port");
    reader = port.readable.getReader();
    signal.addEventListener("abort", stop, { once:true });
    onOpen();
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done || signal.aborted) break;
      if (value?.length) await onData(value);
    }
  } finally {
    signal.removeEventListener("abort", stop);
    // Clear the last display immediately, before a slow port.close().
    try { onEnd(); } finally {
      try { reader?.releaseLock(); } finally { await port.close(); }
    }
  }
}
