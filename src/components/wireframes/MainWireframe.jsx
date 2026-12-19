import React from "react";

const DEFAULT_BAR_HEIGHTS = Array.from(
  { length: 24 },
  (_, index) => 22 + ((index * 17 + (index % 3) * 11) % 68),
);

const ROUNDED_MAP = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
  top: "rounded-t-sm",
};

const GRID_COLS_MAP = {
  1: "grid-cols-1",
  2: "grid-cols-1 xl:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-2 xl:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
};

export function Skeleton({
  className = "",
  rounded = "md",
  animated = true,
  tone = "default",
  ...props
}) {
  const toneClass = tone === "subtle" ? "bg-[#1c2026]" : "bg-[#232830]";
  const radiusClass = ROUNDED_MAP[rounded] ?? rounded;
  const motionClass = animated
    ? "animate-pulse motion-reduce:animate-none"
    : "";

  return (
    <div
      aria-hidden="true"
      className={`${motionClass} ${radiusClass} ${toneClass} ${className}`.trim()}
      {...props}
    />
  );
}

export function SkeletonPanel({ className = "", children, ...props }) {
  return (
    <div
      className={`min-w-0 shrink-0 rounded-lg border border-line bg-panel ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

export function HeaderSkeleton({
  animated = true,
  showActions = true,
  className = "",
}) {
  return (
    <header
      className={`mb-6 flex flex-wrap items-start justify-between gap-4 shrink-0 ${className}`.trim()}
    >
      <div className="min-w-0 flex-1 space-y-2.5">
        <Skeleton animated={animated} tone="subtle" className="h-2.5 w-24" />
        <Skeleton animated={animated} className="h-7 w-52 max-w-full" />
        <Skeleton
          animated={animated}
          tone="subtle"
          className="h-3 w-72 max-w-full"
        />
      </div>

      {showActions && (
        <div className="flex shrink-0 items-center gap-2.5">
          <Skeleton animated={animated} rounded="lg" className="h-9 w-9" />
          <Skeleton animated={animated} rounded="lg" className="h-9 w-28" />
        </div>
      )}
    </header>
  );
}

export function StatusBannerSkeleton({ animated = true, className = "" }) {
  return (
    <section className={`mb-6 shrink-0 ${className}`.trim()} aria-hidden="true">
      <SkeletonPanel className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Skeleton
            animated={animated}
            rounded="lg"
            className="h-9 w-9 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton animated={animated} className="h-3 w-36 max-w-full" />
            <Skeleton
              animated={animated}
              tone="subtle"
              className="h-2.5 w-52 max-w-full"
            />
          </div>
        </div>
        <Skeleton
          animated={animated}
          rounded="md"
          className="h-6 w-20 shrink-0"
        />
      </SkeletonPanel>
    </section>
  );
}

export function MetricCardSkeleton({ animated = true, className = "" }) {
  return (
    <SkeletonPanel className={`p-4 ${className}`.trim()}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Skeleton animated={animated} tone="subtle" className="h-2.5 w-20" />
        <Skeleton
          animated={animated}
          rounded="lg"
          className="h-8 w-8 shrink-0"
        />
      </div>

      <Skeleton animated={animated} className="mb-2.5 h-7 w-24 max-w-full" />
      <Skeleton
        animated={animated}
        tone="subtle"
        className="h-2.5 w-32 max-w-full"
      />

      <Skeleton
        animated={animated}
        rounded="full"
        tone="subtle"
        className="mt-5 h-1.5 w-full"
      />
    </SkeletonPanel>
  );
}

export function ChartCardSkeleton({
  animated = true,
  bars = DEFAULT_BAR_HEIGHTS,
  ticks = 4,
  className = "",
}) {
  const barHeights = Array.isArray(bars)
    ? bars
    : DEFAULT_BAR_HEIGHTS.slice(0, bars);

  return (
    <SkeletonPanel className={`p-5 ${className}`.trim()}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Skeleton animated={animated} tone="subtle" className="h-2.5 w-28" />
          <Skeleton animated={animated} className="h-5 w-36 max-w-full" />
        </div>
        <Skeleton
          animated={animated}
          rounded="md"
          className="h-7 w-20 shrink-0"
        />
      </div>

      <div className="relative flex h-44 items-end gap-1.5 border-b border-line pb-px">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-between"
        >
          <div className="border-t border-dashed border-[#22262c]" />
          <div className="border-t border-dashed border-[#22262c]" />
          <div className="border-t border-dashed border-[#22262c]" />
        </div>

        {barHeights.map((height, index) => (
          <Skeleton
            key={index}
            animated={animated}
            rounded="top"
            className="relative z-10 min-w-0 flex-1"
            style={{ height: `${Math.min(Math.max(height, 10), 96)}%` }}
          />
        ))}
      </div>

      {ticks > 0 && (
        <div className="mt-3.5 flex items-center justify-between gap-2">
          {Array.from({ length: ticks }).map((_, index) => (
            <Skeleton
              key={index}
              animated={animated}
              tone="subtle"
              className="h-2 w-10"
            />
          ))}
        </div>
      )}
    </SkeletonPanel>
  );
}

export function InfoCardSkeleton({ animated = true, className = "" }) {
  return (
    <SkeletonPanel
      className={`flex items-center gap-3.5 p-4 ${className}`.trim()}
    >
      <Skeleton
        animated={animated}
        rounded="lg"
        className="h-10 w-10 shrink-0"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton animated={animated} tone="subtle" className="h-2.5 w-20" />
        <Skeleton animated={animated} className="h-3.5 w-36 max-w-full" />
      </div>
    </SkeletonPanel>
  );
}

export function SectionTitleSkeleton({
  animated = true,
  showRight = false,
  className = "",
}) {
  return (
    <div
      className={`mb-3.5 flex items-center justify-between gap-3 ${className}`.trim()}
    >
      <Skeleton animated={animated} tone="subtle" className="h-3 w-36" />
      {showRight && (
        <Skeleton animated={animated} tone="subtle" className="h-3 w-20" />
      )}
    </div>
  );
}

function MainWireframe({
  label = "Loading system information...",
  animated = true,
  showHeader = true,
  showHeaderActions = true,
  showStatus = true,
  showMetrics = true,
  showCharts = true,
  showInfo = true,
  metricsCount = 4,
  metricsColumns = 4,
  chartsCount = 2,
  chartsColumns = 2,
  chartBarCount = 24,
  infoCount = 6,
  infoColumns = 3,
  className = "",
  children,
}) {
  const barHeights = Array.from(
    { length: chartBarCount },
    (_, index) => 22 + ((index * 17 + (index % 3) * 11) % 68),
  );

  return (
    <main
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`flex min-h-screen min-w-0 flex-1 flex-col overflow-y-auto bg-bg p-5 lg:p-7 ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>

      {showHeader && (
        <HeaderSkeleton animated={animated} showActions={showHeaderActions} />
      )}

      {showStatus && <StatusBannerSkeleton animated={animated} />}

      {showMetrics && metricsCount > 0 && (
        <section className="mb-6 shrink-0">
          <SectionTitleSkeleton animated={animated} />
          <div
            className={`grid gap-4 ${
              GRID_COLS_MAP[metricsColumns] ?? GRID_COLS_MAP[4]
            }`}
          >
            {Array.from({ length: metricsCount }).map((_, index) => (
              <MetricCardSkeleton key={index} animated={animated} />
            ))}
          </div>
        </section>
      )}

      {showCharts && chartsCount > 0 && (
        <section
          className={`mb-6 grid shrink-0 gap-4 ${
            GRID_COLS_MAP[chartsColumns] ?? GRID_COLS_MAP[2]
          }`}
        >
          {Array.from({ length: chartsCount }).map((_, index) => (
            <ChartCardSkeleton
              key={index}
              animated={animated}
              bars={barHeights.map(
                (h, i) => 18 + ((h + index * 23 + i * 7) % 74),
              )}
            />
          ))}
        </section>
      )}

      {showInfo && infoCount > 0 && (
        <section className="shrink-0">
          <SectionTitleSkeleton animated={animated} showRight />
          <div
            className={`grid gap-4 ${
              GRID_COLS_MAP[infoColumns] ?? GRID_COLS_MAP[3]
            }`}
          >
            {Array.from({ length: infoCount }).map((_, index) => (
              <InfoCardSkeleton key={index} animated={animated} />
            ))}
          </div>
        </section>
      )}

      {children}
    </main>
  );
}

export default MainWireframe;
