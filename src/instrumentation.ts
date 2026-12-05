export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startSheetsWorker } = await import("./modules/sheets/worker");
    startSheetsWorker();
  }
}
