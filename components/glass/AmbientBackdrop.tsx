'use client';

export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Base gradient canvas */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#e7effc] via-[#f3f6fd] to-[#eae8f8] dark:from-[#040713] dark:via-[#081022] dark:to-[#070b18]" />

      {/* Luminous floating orbs behind glass */}
      <div className="animate-float-slow absolute -left-24 -top-20 h-[420px] w-[420px] rounded-full bg-sky-300/60 blur-[95px] dark:bg-sky-500/25" />
      <div className="animate-float-slower absolute right-[-80px] top-[8%] h-[460px] w-[460px] rounded-full bg-teal-200/65 blur-[100px] dark:bg-teal-500/22" />
      <div className="animate-float-slow absolute bottom-[-100px] left-[22%] h-[440px] w-[440px] rounded-full bg-violet-300/50 blur-[110px] dark:bg-indigo-600/25" />
      <div className="animate-float-slower absolute bottom-[12%] right-[14%] h-[300px] w-[300px] rounded-full bg-amber-200/55 blur-[95px] dark:bg-amber-500/15" />

      {/* Fine specular wash */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(255,255,255,0.45),transparent_48%)] dark:bg-[radial-gradient(circle_at_20%_15%,rgba(56,189,248,0.08),transparent_48%)]" />
    </div>
  );
}
