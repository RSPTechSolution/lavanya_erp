import { LogoMark } from "@/components/Logo";

/** Shown while a page is prepared: a skeleton in the page's shape, and after a moment the forge mark. */
export default function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="forge-load" aria-hidden="true">
        <div className="forge-ring">
          <svg viewBox="0 0 80 80">
            <defs>
              <linearGradient id="fl-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffb347" />
                <stop offset=".55" stopColor="#ff7a2e" />
                <stop offset="1" stopColor="#e8641e" stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle cx="40" cy="40" r="34" className="track" />
            <circle cx="40" cy="40" r="34" className="arc" />
          </svg>
          <span className="mark"><LogoMark size={30} /></span>
          <i className="spark s1" /><i className="spark s2" /><i className="spark s3" />
        </div>
        <span className="forge-label">Loading</span>
      </div>
      <div className="sk-head"><i className="sk" style={{ width: 240, height: 28 }} /><i className="sk" style={{ width: 340, height: 14 }} /></div>
      <div className="sk-cards">{[0, 1, 2, 3].map((i) => <div key={i} className="sk-card"><i className="sk" style={{ width: "45%", height: 12 }} /><i className="sk" style={{ width: "65%", height: 26 }} /><i className="sk" style={{ width: "100%", height: 22 }} /></div>)}</div>
      <div className="sk-panel">
        <i className="sk" style={{ width: 180, height: 16 }} />
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="sk-row"><i className="sk" style={{ width: 30, height: 30, borderRadius: "50%" }} /><i className="sk" style={{ flex: 2 }} /><i className="sk" style={{ flex: 1 }} /><i className="sk" style={{ flex: 1 }} /><i className="sk" style={{ width: 70 }} /></div>)}
      </div>
    </div>
  );
}
