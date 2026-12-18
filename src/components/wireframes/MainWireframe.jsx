import React from "react";

function MainWireframe() {
  const Skeleton = ({ className = "" }) => (
    <div className={`animate-pulse rounded-md bg-white/[0.07] ${className}`} />
  );

  return (
    <main className="min-h-screen flex-1 overflow-hidden bg-[#0c0c0d] p-6 lg:p-8">
      {/* Header */}
      <header className="mb-8 flex items-start justify-between">
        <div className="space-y-3">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>

        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </header>

      {/* System Status */}
      <section className="mb-8 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/2 p-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-2 w-48" />
          </div>
        </div>
        <Skeleton className="h-6 w-20 rounded-full" />
      </section>

      {/* Resource Cards */}
      <section className="mb-8">
        <Skeleton className="mb-4 h-3 w-36" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="rounded-xl border border-white/[0.07] bg-white/2 p-5"
            >
              <div className="mb-5 flex items-center justify-between">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-8 w-8 rounded-lg" />
              </div>

              <Skeleton className="mb-3 h-8 w-24" />
              <Skeleton className="h-2 w-32" />

              <Skeleton className="mt-6 h-1.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      </section>

      {/* Charts */}
      <section className="mb-8 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {["CPU PERFORMANCE", "MEMORY USAGE"].map((title) => (
          <div
            key={title}
            className="rounded-xl border border-white/[0.07] bg-white/2 p-5"
          >
            <div className="mb-6 flex items-center justify-between">
              <div className="space-y-2">
                <Skeleton className="h-2 w-28" />
                <Skeleton className="h-5 w-32" />
              </div>
              <Skeleton className="h-7 w-16 rounded-md" />
            </div>

            <div className="flex h-44 items-end gap-2">
              {Array.from({ length: 24 }).map((_, index) => (
                <Skeleton
                  key={index}
                  className="flex-1 rounded-t-sm"
                  style={{
                    height: `${20 + ((index * 17) % 70)}%`,
                  }}
                />
              ))}
            </div>

            <div className="mt-5 flex justify-between">
              <Skeleton className="h-2 w-10" />
              <Skeleton className="h-2 w-10" />
              <Skeleton className="h-2 w-10" />
              <Skeleton className="h-2 w-10" />
            </div>
          </div>
        ))}
      </section>

      {/* Hardware Information */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-3 w-20" />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-4 rounded-xl border border-white/[0.07] bg-white/2 p-4"
            >
              <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-2 w-20" />
                <Skeleton className="h-3 w-32 max-w-full" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

export default MainWireframe;
