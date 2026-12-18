import React from "react";

function SideBarWireframe() {
  const sections = [
    { title: "OVERVIEW", items: 1 },
    { title: "TELEMETRY", items: 7 },
    { title: "HARDWARE", items: 6 },
    { title: "MONITORING", items: 2 },
    { title: "PREFERENCES", items: 1 },
  ];

  const Skeleton = ({ className = "" }) => (
    <div className={`animate-pulse rounded-md bg-white/[0.07] ${className}`} />
  );

  return (
    <aside className="flex h-screen w-62.5 shrink-0 flex-col border-r border-white/[0.07] bg-[#101011] px-3 py-4">
      {/* Brand Skeleton */}
      <div className="mb-8 flex items-center gap-3 border-b border-white/[0.07] px-2 pb-5">
        <Skeleton className="h-10 w-10 rounded-xl" />

        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-2 w-32" />
        </div>
      </div>

      {/* Navigation Skeleton */}
      <div className="flex-1 space-y-6 overflow-hidden">
        {sections.map((section) => (
          <div key={section.title}>
            <Skeleton className="mb-3 ml-3 h-2 w-20" />

            <div className="space-y-2">
              {Array.from({ length: section.items }).map((_, index) => (
                <div
                  key={`${section.title}-${index}`}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5"
                >
                  <Skeleton className="h-4 w-4 rounded" />
                  <Skeleton
                    className={`h-2.5 ${index % 2 === 0 ? "w-24" : "w-20"}`}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Workstation Footer Skeleton */}
      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="rounded-lg bg-white/3 p-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-2 w-20" />
            <Skeleton className="h-2 w-2 rounded-full" />
          </div>

          <Skeleton className="mt-3 h-3 w-28" />
          <Skeleton className="mt-2 h-2 w-20" />
          <Skeleton className="mt-3 h-2 w-12" />
        </div>
      </div>
    </aside>
  );
}

export default SideBarWireframe;
