const paths: Record<string, string> = {
  dashboard: "M4 13h6V4H4zM14 20h6v-9h-6zM14 8h6V4h-6zM4 20h6v-3H4z",
  employees: "M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 010 7M21.5 20c-.5-2.6-1.9-4.3-3.8-5",
  attendance: "M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 7.5V12l3 2",
  payroll: "M3 5h18v14H3zM3 10h18M7 15h4",
  loans: "M4 7h16v10H4zM12 10v4M4 11h2M18 13h2",
  leave: "M5 6h14v13H5zM5 10h14M9 4v4M15 4v4M9.5 14.5l2 2 3.5-3.5",
  filings: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  reports: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  shifts: "M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 3.5V12h8.5",
  users: "M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6",
  device: "M7 3h10v18H7zM10 18h4",
  note: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  trash: "M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5",
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] ?? ""} />
    </svg>
  );
}
