/** Fetch a file and save it, so the caller knows when it has arrived. Anything unexpected is left to the browser. */
export async function download(href: string): Promise<void> {
  try {
    const r = await fetch(href);
    const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1];
    if (!r.ok || !name) { location.href = href; return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    location.href = href;
  }
}
